import "server-only";
import { db } from "../db";
import { audienceLabel, CREDIT_COSTS } from "../config";
import { generateImage, generateText } from "../ai";
import { ImageGenerationError } from "../ai/image";
import { buildCoverPrompt, ensureNoText, styleById } from "../image-prompts";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { getOwnedBook } from "./ghostwriting";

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

/**
 * The error to show when every image provider failed. The free provider's "daily limit"
 * message is ONLY used when nothing but the free provider was tried.
 */
function imageFailure(err: unknown): unknown {
  if (!(err instanceof ImageGenerationError)) return err;
  const out =
    err.allFree && (err.primary?.code === "RATE_LIMIT" || err.primary?.code === "QUOTA")
      ? new AppError("Today's free cover-design limit has been reached. Please try again tomorrow — or upload your own picture (free). Your credits were refunded.", 429, "IMAGE_LIMIT")
      : err.primary?.code === "BAD_OUTPUT"
        ? new AppError("The image service gave an unusable picture. Your credits were refunded — please try again.", 502, "IMAGE_FAILED")
        : new AppError("Image service is temporarily unavailable. Your credits were refunded — please try again in a few minutes.", 503, "IMAGE_UNAVAILABLE");
  out.cause = err; // the raw provider errors stay in the Job record (admin only)
  return out;
}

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

/** The author's own picture as cover artwork (free). */
export async function uploadCoverArt(userId: string, bookId: string, file: File) {
  await getOwnedBook(userId, bookId);
  if (!IMAGE_TYPES.includes(file.type)) throw new AppError("Please upload a PNG, JPG or WEBP image.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("Image is too big (max 4 MB) — please use a smaller picture.");
  return addBookFile({ userId, bookId, kind: "cover_art", data: new Uint8Array(await file.arrayBuffer()), mime: file.type, meta: { source: "upload", filename: file.name } });
}

/** Save the finished front cover made in the cover editor (free). */
export async function saveFinalCover(userId: string, bookId: string, file: File) {
  await getOwnedBook(userId, bookId);
  if (file.type !== "image/jpeg") throw new AppError("Cover must be a JPG.");
  if (file.size > MAX_UPLOAD_BYTES) throw new AppError("Cover is too big (max 4 MB).");
  const saved = await addBookFile({ userId, bookId, kind: "cover_front", data: new Uint8Array(await file.arrayBuffer()), mime: "image/jpeg", replace: true, meta: { width: 1600, height: 2560 } });
  await db.book.update({ where: { id: bookId }, data: { coverFileId: saved.id } });
  return saved;
}
