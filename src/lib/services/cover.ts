import "server-only";
import { db } from "../db";
import { audienceLabel, COVER_STYLES, CREDIT_COSTS } from "../config";
import { AIError, generateImage, generateText } from "../ai";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { getOwnedBook } from "./ghostwriting";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
// Vercel accepts request bodies up to 4.5 MB
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export type CoverMode = "full" | "art";
export type CoverText = { title: string; subtitle: string; author: string };

/**
 * AI cover.
 *  - "full": a complete designed cover with the title, subtitle and author written by the AI.
 *  - "art":  artwork only (no text) — the cover editor adds the text on top.
 */
export async function generateCoverArt(userId: string, bookId: string, opts: { style: string; extra: string; mode: CoverMode; text: CoverText }) {
  const book = await getOwnedBook(userId, bookId);
  const style = COVER_STYLES.find((s) => s.id === opts.style) ?? COVER_STYLES[0];
  const title = (opts.text.title || book.title).trim().slice(0, 120);
  const subtitle = opts.text.subtitle.trim().slice(0, 120);
  const author = (opts.text.author || book.authorName).trim().slice(0, 80);
  if (opts.mode === "full" && !author) throw new AppError("Type the author name first — it is printed on the cover.");

  return runJob(
    {
      userId,
      bookId,
      type: "design.cover",
      cost: CREDIT_COSTS["design.cover"],
      description: `${opts.mode === "full" ? "AI cover" : "Cover artwork"}: ${book.title}`,
      input: { style: style.id, extra: opts.extra, mode: opts.mode },
    },
    async () => {
      // Image models tend to print any words they are given, so describe the PICTURE only.
      const scene = await coverScene(book, opts.extra);
      // Keep the "full" prompt SHORT: image models tend to print any extra words (tested — long prompts gave gibberish taglines).
      const prompt = (
        opts.mode === "full"
          ? [
              `Book cover. Title "${title.toUpperCase()}" at the top.`,
              subtitle ? `Small subtitle "${subtitle}" under the title.` : "",
              `"${author.toUpperCase()}" at the bottom.`,
              `${scene.replace(/\.$/, "")}. ${style.prompt}.`,
            ]
          : [
              "Artwork for the front of a book cover, portrait.",
              `Illustration: ${scene}`,
              `Style: ${style.prompt}, ${book.genre} genre.`,
              "One strong focal point. Keep the top quarter and the bottom fifth calm and uncluttered so a title and author name can be placed there.",
              "IMPORTANT: absolutely no text, letters, words, numbers, logos or watermarks anywhere in the image.",
            ]
      )
        .filter(Boolean)
        .join("\n");

      // Two designs at once: the author picks the better one (AI lettering is right about 2 times out of 3).
      // Each image uses ~800 of Cloudflare's 10,000 free daily "neurons", so we don't make more.
      const results = await Promise.allSettled([1, 2].map(() => generateImage({ prompt, orientation: "portrait" })));
      const images = results.filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof generateImage>>> => r.status === "fulfilled").map((r) => r.value);
      if (images.length === 0) {
        const err = (results[0] as PromiseRejectedResult).reason;
        // Every image service is at its limit (free daily allowance used up / paid account empty)
        if (err instanceof AIError && (err.code === "RATE_LIMIT" || err.code === "QUOTA")) {
          throw new AppError(
            "Today's free cover-design limit has been reached. Please try again tomorrow — or upload your own picture (free). Your credits were refunded.",
            429,
            "IMAGE_LIMIT",
          );
        }
        throw err;
      }

      const files = [];
      for (const img of images) {
        files.push(
          await addBookFile({ userId, bookId, kind: "cover_art", data: img.data, mime: img.mime, meta: { source: "ai", mode: opts.mode, style: style.id, provider: img.provider } }),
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
