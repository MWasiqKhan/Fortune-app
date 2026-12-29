import "server-only";
import { db } from "../db";
import { audienceLabel, CREDIT_COSTS } from "../config";
import { generateImage, generateText } from "../ai";
import { imageFailure as imageError } from "./image-errors";
import { buildCoverPrompt, ensureNoText, styleById } from "../image-prompts";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { getOwnedBook } from "./ghostwriting";
import sharp from "sharp";
import { readSettings, type BookSettings } from "../book-settings";
import { TRIM_SIZES, type TrimSize } from "../config";
import { loadBookContent } from "../publishing/content";
import { buildPrintCoverPdf, coverDimensions, MIN_PAGES_FOR_SPINE_TEXT, spineWidthIn, type Paper } from "../publishing/cover-pdf";
import { detectSpine, splitWrap } from "../publishing/wrap-cover";
import { readStoredFile } from "../storage";
import { KDP_MIN_PAGES } from "./publishing";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
// Vercel accepts request bodies up to 4.5 MB
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export type CoverMode = "full" | "art";
export type CoverText = { title: string; subtitle: string; author: string };

/** Kindle ebook cover size (Amazon's recommended 1:1.6). AI art is resized to exactly this. */
export const COVER_SIZE = { width: 1600, height: 2560 };

export type CoverOptions = {
  style: string;
  extra: string; // what should be on it (the author's words)
  mode: CoverMode;
  text: CoverText;
  mood?: string;
  palette?: string;
  /** "Advanced": the author's own edited prompt — used as it is (lettering still forbidden for "art"). */
  prompt?: string;
};

/** Everything the prompt is built from: the scene comes from a short AI call (free), the rest from fields. */
async function coverPromptFor(book: Awaited<ReturnType<typeof getOwnedBook>>, opts: CoverOptions) {
  const title = (opts.text.title || book.title).trim().slice(0, 120);
  const subtitle = opts.text.subtitle.trim().slice(0, 120);
  const author = (opts.text.author || book.authorName).trim().slice(0, 80);
  // Image models tend to print any words they are given, so the scene describes the PICTURE only.
  const scene = await coverScene(book, opts.extra);
  return buildCoverPrompt({
    mode: opts.mode,
    scene,
    styleId: opts.style,
    genre: book.genre,
    audience: book.audience,
    mood: opts.mood,
    palette: opts.palette,
    title,
    subtitle,
    author,
  });
}

/** "Advanced" box: show the exact prompt before generating (free). */
export async function previewCoverPrompt(userId: string, bookId: string, opts: CoverOptions) {
  const book = await getOwnedBook(userId, bookId);
  return coverPromptFor(book, opts);
}

const imageFailure = (err: unknown) => imageError(err, "cover");

/**
 * AI cover.
 *  - "full": a complete designed cover with the title, subtitle and author written by the AI.
 *  - "art":  artwork only (no text) — the cover editor adds the text on top.
 */
export async function generateCoverArt(userId: string, bookId: string, opts: CoverOptions) {
  const book = await getOwnedBook(userId, bookId);
  const style = styleById(opts.style);
  const author = (opts.text.author || book.authorName).trim();
  if (opts.mode === "full" && !author) throw new AppError("Type the author name first — it is printed on the cover.");
  const custom = opts.prompt?.trim();

  return runJob(
    {
      userId,
      bookId,
      type: "design.cover",
      cost: CREDIT_COSTS["design.cover"],
      description: opts.mode === "full" ? "AI cover" : "AI cover artwork",
      input: { style: style.id, extra: opts.extra, mode: opts.mode, mood: opts.mood ?? "", palette: opts.palette ?? "", customPrompt: Boolean(custom) },
    },
    async () => {
      const prompt = custom ? (opts.mode === "art" ? ensureNoText(custom) : custom) : await coverPromptFor(book, opts);

      // Two designs at once: the author picks the better one (AI lettering is not always perfect).
      const results = await Promise.allSettled(
        [1, 2].map(() => generateImage({ prompt, orientation: "portrait", quality: "final", target: COVER_SIZE })),
      );
      const images = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof generateImage>>> => r.status === "fulfilled").map((r) => r.value);
      if (images.length === 0) throw imageFailure((results[0] as PromiseRejectedResult).reason);

      const files = [];
      for (const img of images) {
        files.push(
          await addBookFile({
            userId,
            bookId,
            kind: "cover_art",
            data: img.data,
            mime: img.mime,
            meta: { source: "ai", mode: opts.mode, style: style.id, provider: img.provider, width: img.width, height: img.height, prompt: prompt.slice(0, 4000) },
          }),
        );
      }
      return { result: files, provider: images[0].provider, preview: `${files.length} ${opts.mode} cover(s) (${style.label})` };
    },
  );
}

/** Turn the book idea into a one-sentence visual scene (no names, no quotes) for the image model. */
async function coverScene(book: { title: string; genre: string; audience: string; idea: string }, extra: string) {
  const readers = audienceLabel(book.audience);
  const fallback = `a striking scene that captures this ${book.genre} story for ${readers} readers`;
  try {
    const { text } = await generateText({
      system: "You are a book cover art director. You describe pictures, never text.",
      prompt: `Describe ONE striking illustration for the cover of this ${book.genre} book for ${readers} readers. The picture must suit that age group.
Book idea: ${book.idea.slice(0, 800)}
${extra.trim() ? `The author wants: ${extra.trim().slice(0, 300)}` : ""}
Rules: one sentence, max 45 words, only what is visible (characters, setting, light, mood). No names, no quotes, no words or signs in the scene. Reply with the sentence only.`,
      temperature: 0.8,
      maxTokens: 1500, // reasoning models (Groq gpt-oss) need room to think before answering
    });
    const scene = text.replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
    return scene.length > 15 ? scene.slice(0, 400) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * The author's own picture (free). role "art" = artwork for the cover editor; "front" / "back" = a finished
 * cover the author already has ("I already have a cover").
 */
export async function uploadCoverArt(userId: string, bookId: string, file: File, role: "art" | "front" | "back" | "wrap" = "art") {
  await getOwnedBook(userId, bookId);
  if (!IMAGE_TYPES.includes(file.type)) throw new AppError("Please upload a PNG, JPG or WEBP image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("Image is too big (max 4 MB) — please use a smaller picture.");
  return addBookFile({ userId, bookId, kind: "cover_art", data: new Uint8Array(await file.arrayBuffer()), mime: file.type, meta: { source: "upload", role, filename: file.name } });
}

/** Save the finished front cover made in the cover editor (free). */
export async function saveFinalCover(userId: string, bookId: string, file: File) {
  await getOwnedBook(userId, bookId);
  if (file.type !== "image/jpeg") throw new AppError("Cover must be a JPG.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("Cover is too big (max 4 MB).");
  const saved = await addBookFile({ userId, bookId, kind: "cover_front", data: new Uint8Array(await file.arrayBuffer()), mime: "image/jpeg", replace: true, meta: { width: 1600, height: 2560 } });
  // A cover made in the editor replaces an own finished cover that was used before
  const book = await db.book.findUniqueOrThrow({ where: { id: bookId }, select: { settings: true } });
  const settings: BookSettings = { ...readSettings(book.settings), ownFrontId: "", ownBackId: "", ownSpineId: "" };
  await db.book.update({ where: { id: bookId }, data: { coverFileId: saved.id, settings } });
  return saved;
}

/** Kindle ebook cover (1600 × 2560) from any front cover: cropped if the shape is close, else fitted on a blurred copy of itself. */
export async function toEbookCover(data: Uint8Array) {
  const src = Buffer.from(data);
  const { width = 0, height = 0 } = await sharp(src).metadata();
  const target = COVER_SIZE.width / COVER_SIZE.height;
  const close = width > 0 && height > 0 && Math.abs(width / height - target) / target < 0.04;
  if (close) return new Uint8Array(await sharp(src).resize(COVER_SIZE.width, COVER_SIZE.height, { fit: "cover", kernel: "lanczos3" }).jpeg({ quality: 92 }).toBuffer());
  const bg = await sharp(src).resize(COVER_SIZE.width, COVER_SIZE.height, { fit: "cover" }).blur(40).modulate({ brightness: 0.8 }).toBuffer();
  const fg = await sharp(src).resize(COVER_SIZE.width, COVER_SIZE.height, { fit: "inside", kernel: "lanczos3" }).toBuffer();
  return new Uint8Array(await sharp(bg).composite([{ input: fg, gravity: "centre" }]).jpeg({ quality: 92 }).toBuffer());
}

export type OwnCoverInput = {
  frontId?: string;
  backId?: string;
  /** One picture with back + spine + front; left/right = the spine lines as fractions of its width. */
  wrap?: { fileId: string; left: number; right: number };
  pageCount: number;
  trimSize: TrimSize;
  paper: Paper;
  barcode: boolean;
  spineText: boolean;
  backCoverText?: string;
  coverColor?: string;
  coverTextColor?: string;
};

/**
 * "I already have a cover" (free): from the author's finished front (and optional back) image, make the
 * Kindle ebook cover JPG plus full-wrap paperback covers for Amazon KDP and IngramSpark.
 */
export async function buildOwnCover(userId: string, bookId: string, input: OwnCoverInput) {
  const book = await getOwnedBook(userId, bookId);
  const warnings: string[] = [];
  const trim = TRIM_SIZES[input.trimSize];

  // One picture: cut it into back / spine / front and use those parts like separately uploaded images
  let frontId = input.frontId;
  let backId = input.backId;
  let spineId = "";
  let spineColours: { coverColor: string; coverTextColor: string } | null = null;
  let ebookSource: Uint8Array | undefined;
  if (input.wrap) {
    const wrapFile = await db.bookFile.findFirst({ where: { id: input.wrap.fileId, bookId, kind: "cover_art" } });
    if (!wrapFile) throw new AppError("Your cover picture was not found — please upload it again.");
    const parts = await splitWrap(await readStoredFile(wrapFile.storageKey), input.wrap, {
      trimWidthIn: trim.width,
      trimHeightIn: trim.height,
      spineIn: spineWidthIn(input.pageCount, "kdp", input.paper),
    }).catch((e: Error) => {
      throw new AppError(e.message);
    });
    const save = (data: Uint8Array, role: string) => addBookFile({ userId, bookId, kind: "cover_art", data, mime: "image/jpeg", meta: { source: "wrap", role, wrapId: wrapFile.id } });
    const [f, b, s] = await Promise.all([save(parts.front, "front"), save(parts.back, "back"), parts.spine ? save(parts.spine, "spine") : null]);
    frontId = f.id;
    backId = b.id;
    spineId = s?.id ?? "";
    if (!parts.spine) spineColours = { coverColor: parts.spineColor, coverTextColor: parts.spineTextColor };
    ebookSource = parts.ebookFront;
    warnings.push(...parts.warnings);
  }

  const own = async (id: string | undefined, label: string) => {
    if (!id) return null;
    const f = await db.bookFile.findFirst({ where: { id, bookId, kind: "cover_art" } });
    if (!f) throw new AppError(`The ${label} image was not found — please upload it again.`);
    return f;
  };
  const front = await own(frontId, "front cover");
  if (!front) throw new AppError("Upload your front cover first.");
  const back = await own(backId, "back cover");

  const prev = readSettings(book.settings);
  const settings: BookSettings = {
    ...prev,
    trimSize: input.trimSize,
    paper: input.paper,
    ownFrontId: front.id,
    ownBackId: back?.id ?? "",
    ownSpineId: spineId,
    backCoverText: input.backCoverText ?? prev.backCoverText,
    coverColor: spineColours?.coverColor ?? input.coverColor ?? prev.coverColor,
    coverTextColor: spineColours?.coverTextColor ?? input.coverTextColor ?? prev.coverTextColor,
  };
  await db.book.update({ where: { id: bookId }, data: { settings } });

  const content = await loadBookContent(bookId);
  const frontData = content.ownFront!;
  const { width = 0, height = 0 } = await sharp(Buffer.from(frontData)).metadata();
  if (!input.wrap && (width < trim.width * 300 * 0.9 || height < trim.height * 300 * 0.9)) {
    warnings.push(`Your front image is ${width} × ${height} px. For a sharp paperback it should be at least ${Math.round(trim.width * 300)} × ${Math.round(trim.height * 300)} px (300 DPI) — it has been enlarged, so it may look soft in print.`);
  }
  if (input.pageCount < KDP_MIN_PAGES) warnings.push(`Paperbacks need at least ${KDP_MIN_PAGES} pages — the ebook cover is fine.`);
  if (input.spineText && input.pageCount < MIN_PAGES_FOR_SPINE_TEXT) warnings.push(`No text on the spine: printers only allow it from ${MIN_PAGES_FOR_SPINE_TEXT} pages (yours has ${input.pageCount}).`);

  const opts = { paper: input.paper, barcode: input.barcode, spineText: input.spineText };
  const [ebook, kdp, ingram] = await Promise.all([
    toEbookCover(ebookSource ?? frontData),
    buildPrintCoverPdf(content, input.pageCount, { ...opts, platform: "kdp" }),
    buildPrintCoverPdf(content, input.pageCount, { ...opts, platform: "ingram" }),
  ]);
  const kd = coverDimensions(input.trimSize, input.pageCount, "kdp", input.paper);
  const id = coverDimensions(input.trimSize, input.pageCount, "ingram", input.paper);
  const meta = { own: true, pageCount: input.pageCount, trimSize: input.trimSize, trimLabel: trim.label, paper: input.paper, coverWidthIn: kd.widthIn, coverHeightIn: kd.heightIn, spineIn: kd.spineIn, ingramWidthIn: id.widthIn, ingramSpineIn: id.spineIn };

  const ebookFile = await addBookFile({ userId, bookId, kind: "cover_front", data: ebook, mime: "image/jpeg", replace: true, meta: { width: COVER_SIZE.width, height: COVER_SIZE.height, own: true } });
  await db.book.update({ where: { id: bookId }, data: { coverFileId: ebookFile.id } });
  const [kdpFile, ingramFile] = await Promise.all([
    addBookFile({ userId, bookId, kind: "print_cover_pdf", data: kdp, mime: "application/pdf", replace: true, meta }),
    addBookFile({ userId, bookId, kind: "ingram_cover_pdf", data: ingram, mime: "application/pdf", replace: true, meta }),
  ]);
  return { ebook: ebookFile.id, kdp: kdpFile.id, ingram: ingramFile.id, ...meta, warnings };
}

/** Find the spine lines in an uploaded one-picture cover (back + spine + front), as fractions of its width. */
export async function detectWrapSpine(userId: string, bookId: string, input: { fileId: string; trimSize: TrimSize; pageCount: number; paper: Paper }) {
  await getOwnedBook(userId, bookId);
  const file = await db.bookFile.findFirst({ where: { id: input.fileId, bookId, kind: "cover_art" } });
  if (!file) throw new AppError("Your cover picture was not found — please upload it again.");
  const spineIn = spineWidthIn(input.pageCount, "kdp", input.paper);
  return detectSpine(await readStoredFile(file.storageKey), spineIn / (2 * TRIM_SIZES[input.trimSize].width + spineIn));
}
