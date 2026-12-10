import "server-only";
import { z } from "zod";
import { db } from "../db";
import { CREDIT_COSTS, CHAPTER_TARGET_WORDS } from "../config";
import { generateJSON, streamText, friendlyAIMessage } from "../ai";
import { completeJob, failJob, runJob, startJob } from "../jobs";
import { AppError } from "../errors";
import { chapterPrompt, GHOSTWRITER_SYSTEM, OUTLINE_SCHEMA, outlinePrompt } from "./prompts";

export const bookInput = z.object({
  title: z.string().trim().min(1).max(200),
  genre: z.string().trim().min(1).max(100),
  audience: z.string().trim().min(1).max(200),
  idea: z.string().trim().min(10, "Please describe your idea in at least a sentence").max(5000),
});

export async function getOwnedBook(userId: string, bookId: string) {
  const book = await db.book.findFirst({ where: { id: bookId, userId } });
  if (!book) throw new AppError("Book not found.", 404, "NOT_FOUND");
  return book;
}

export async function generateOutline(userId: string, bookId: string, chapterCount: number) {
  const book = await getOwnedBook(userId, bookId);
  const count = Math.min(Math.max(Math.round(chapterCount) || 10, 3), 30);
  const cost = CREDIT_COSTS["ghostwriting.outline"];

  return runJob(
    { userId, bookId, type: "ghostwriting.outline", cost, description: `Outline: ${book.title}`, input: { chapterCount: count } },
    async () => {
      const { data, provider } = await generateJSON<{ chapters: { title: string; summary: string }[] }>({
        system: GHOSTWRITER_SYSTEM,
        prompt: outlinePrompt(book, count),
        schema: OUTLINE_SCHEMA,
      });
      const chapters = (data.chapters ?? []).filter((c) => c?.title);
      if (chapters.length === 0) throw new AppError("The AI returned an empty outline. Your credits were refunded.", 502);

      // Replace the old outline (and its chapters) with the new one.
      await db.$transaction([
        db.chapter.deleteMany({ where: { bookId } }),
        db.chapter.createMany({
          data: chapters.map((c, i) => ({
            bookId,
            number: i + 1,
            title: String(c.title).replace(/^chapter\s*\d+\s*[:.-]\s*/i, "").slice(0, 300),
            summary: String(c.summary ?? "").slice(0, 2000),
          })),
        }),
        db.book.update({ where: { id: bookId }, data: { status: "outlined" } }),
      ]);
      return { result: chapters.length, provider, preview: chapters.map((c) => c.title).join(" | ") };
    },
  );
}

/** Marker the client looks for when a stream fails mid-way. */
export const STREAM_ERROR_MARKER = "\n\n[[FP_ERROR]]";

/**
 * Generate (or regenerate) one chapter and stream it to the browser.
 * Credits are taken before we start. The chapter is saved when the stream
 * finishes — even if the user closes the page. On failure we refund.
 */
export async function streamChapter(userId: string, chapterId: string, instructions?: string) {
  const chapter = await db.chapter.findFirst({ where: { id: chapterId, book: { userId } }, include: { book: true } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const { book } = chapter;
  const outline = await db.chapter.findMany({
    where: { bookId: book.id },
    orderBy: { number: "asc" },
    select: { number: true, title: true, summary: true, content: true },
  });
  const prev = outline.find((c) => c.number === chapter.number - 1);

  const job = await startJob({
    userId,
    bookId: book.id,
    type: "ghostwriting.chapter",
    cost: CREDIT_COSTS["ghostwriting.chapter"],
    description: `Chapter ${chapter.number}: ${chapter.title}`.slice(0, 200),
    input: { chapterId, instructions: instructions ?? null },
  });

  const prompt = chapterPrompt({
    book,
    outline,
    chapter,
    previousEnding: prev?.content ? prev.content.slice(-1200) : undefined,
    targetWords: CHAPTER_TARGET_WORDS,
    instructions: instructions?.slice(0, 1000),
  });

  // Start the AI before returning, so "busy" errors become a normal JSON error (with refund).
  let started: Awaited<ReturnType<typeof streamText>>;
  try {
    started = await streamText({ system: GHOSTWRITER_SYSTEM, prompt, maxTokens: 8192 });
  } catch (err) {
    await failJob(job.id, err);
    throw new AppError(friendlyAIMessage(err), 503, "AI_FAILED");
  }

  const encoder = new TextEncoder();
  let clientGone = false;

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (s: string) => {
        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(s));
        } catch {
          clientGone = true;
        }
      };
      let text = "";
      try {
        for await (const piece of started.stream) {
          text += piece;
          send(piece);
        }
        text = text.trim();
        if (!text) throw new Error("Empty chapter");
        await db.chapter.update({ where: { id: chapter.id }, data: { content: text } });
        await db.book.update({ where: { id: book.id }, data: { status: "writing" } });
        await completeJob(job.id, started.provider, text);
      } catch (err) {
        await failJob(job.id, err);
        send(STREAM_ERROR_MARKER + friendlyAIMessage(err));
      } finally {
        if (!clientGone) controller.close();
      }
    },
    cancel() {
      clientGone = true; // keep generating & save anyway
    },
  });

  return new Response(body, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-job-id": job.id,
      "x-ai-provider": started.provider,
    },
  });
}
