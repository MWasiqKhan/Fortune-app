import "server-only";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { z } from "zod";
import { db } from "../db";
import { AUDIENCES, CHAPTER_LENGTHS, CREDIT_COSTS, chapterLength, isPictureBook, lengthAllowed, PICTURE_BOOK, type AudienceId, type ChapterLength } from "../config";
import { AIError, generateJSON, generateText, streamText, type StreamEnd } from "../ai";
import { completeJob, failJob, jobFailedError, runJob, startJob } from "../jobs";
import { AppError } from "../errors";
import { userMessage } from "../user-errors";
import { isCompleteChapter, lastSentenceEnd, stripTitleLine, trimRepeatedOpening } from "../chapter-check";
import { EMPTY_BIBLE, enforceAuthorNames, isEmptyBible, mergeNewEntities, readStoryBible, STORY_BIBLE_JSON_SCHEMA, type StoryCharacter, type StoryPlace } from "../story-bible";
import { saveChapterVersion } from "../chapter-versions";
import {
  chapterPrompt,
  continuationPrompt,
  GHOSTWRITER_SYSTEM,
  NEW_ENTITIES_SCHEMA,
  newEntitiesPrompt,
  OUTLINE_SCHEMA,
  outlinePrompt,
  recapPrompt,
  storyBibleFromChaptersPrompt,
} from "./prompts";

export const bookInput = z.object({
  title: z.string().trim().min(1).max(200),
  genre: z.string().trim().min(1).max(100),
  audience: z.enum(AUDIENCES.map((a) => a.id) as [AudienceId, ...AudienceId[]], { message: "Please choose who the book is for" }),
  audienceNote: z.string().trim().max(500).optional(),
  chapterLength: z.enum(Object.keys(CHAPTER_LENGTHS) as [ChapterLength, ...ChapterLength[]]).optional(),
  idea: z.string().trim().min(10, "Please describe your idea in at least a sentence").max(5000),
});

/** The picture-book length only suits young children — refuse it for other audiences. */
export function checkLength(length: string | null | undefined, audience: string) {
  if (length && !lengthAllowed(length, audience)) throw new AppError("The picture book length is only for Children (5–8). Please choose another length.");
}

export async function getOwnedBook(userId: string, bookId: string) {
  const book = await db.book.findFirst({ where: { id: bookId, userId } });
  if (!book) throw new AppError("Book not found.", 404, "NOT_FOUND");
  return book;
}

export async function generateOutline(userId: string, bookId: string, chapterCount: number) {
  const book = await getOwnedBook(userId, bookId);
  const count = isPictureBook(book)
    ? Math.min(Math.max(Math.round(chapterCount) || PICTURE_BOOK.defaultPages, PICTURE_BOOK.minPages), PICTURE_BOOK.maxPages)
    : Math.min(Math.max(Math.round(chapterCount) || 10, 3), 30);
  const cost = CREDIT_COSTS["ghostwriting.outline"];

  return runJob(
    { userId, bookId, type: "ghostwriting.outline", cost, description: `Outline: ${book.title}`, input: { chapterCount: count } },
    async () => {
      const { data, provider } = await generateJSON<{ storyBible?: unknown; chapters: { title: string; summary: string }[] }>({
        system: GHOSTWRITER_SYSTEM,
        prompt: outlinePrompt(book, count),
        schema: OUTLINE_SCHEMA,
        maxTokens: 12000,
      });
      const chapters = (data.chapters ?? []).filter((c) => c?.title);
      if (chapters.length === 0) throw new AppError("The AI returned an empty outline. Your credits were refunded.", 502);

      // The Story Bible comes with the outline (no extra cost). If the author already has one, keep
      // every existing entry exactly and only add new names (marked "added by AI").
      const fresh = enforceAuthorNames(readStoryBible(data.storyBible) ?? EMPTY_BIBLE, book.idea).bible; // the author's names are final
      const existing = readStoryBible(book.storyBible);
      const storyBible = existing && !isEmptyBible(existing) ? mergeNewEntities(existing, fresh).bible : fresh;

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
        db.book.update({ where: { id: bookId }, data: { status: "outlined", storyBible } }),
      ]);
      return { result: chapters.length, provider, preview: chapters.map((c) => c.title).join(" | ") };
    },
  );
}

/**
 * For books written before the Story Bible existed (or after the author cleared it):
 * read the written chapters and build the Story Bible from them. Costs credits.
 */
export async function buildStoryBibleFromChapters(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const chapters = await db.chapter.findMany({
    where: { bookId, NOT: { content: "" } },
    orderBy: { number: "asc" },
    select: { number: true, title: true, content: true },
  });
  if (chapters.length === 0) throw new AppError("Write at least one chapter first — or generate the outline, which creates the Story Bible.");
  // Keep the request a sensible size: up to ~12,000 characters per chapter, ~150,000 in total.
  const perChapter = Math.min(12000, Math.floor(150000 / chapters.length));

  return runJob(
    {
      userId,
      bookId,
      type: "ghostwriting.storyBible",
      cost: CREDIT_COSTS["ghostwriting.storyBible"],
      description: `Story Bible: ${book.title}`,
      input: { chapters: chapters.length },
    },
    async () => {
      const { data, provider } = await generateJSON<unknown>({
        prompt: storyBibleFromChaptersPrompt(
          book,
          chapters.map((c) => ({ number: c.number, title: c.title, text: c.content.slice(0, perChapter) })),
        ),
        schema: STORY_BIBLE_JSON_SCHEMA,
        temperature: 0.2,
        maxTokens: 8000,
      });
      const read = readStoryBible(data);
      const bible = read && enforceAuthorNames(read, book.idea).bible;
      if (!bible || isEmptyBible(bible)) throw new AIError("Story Bible was empty", "BAD_OUTPUT", provider);
      await db.book.update({ where: { id: bookId }, data: { storyBible: bible } });
      return { result: bible, provider, preview: `${bible.characters.length} characters, ${bible.places.length} places` };
    },
  );
}

/**
 * After a chapter is written: add NEW named characters / places to the Story Bible (marked
 * "added by AI" so the author can review them). Free and best-effort.
 */
export async function addNewNamesToBible(chapterId: string) {
  const ch = await db.chapter.findUnique({ where: { id: chapterId }, select: { number: true, title: true, content: true, bookId: true, book: { select: { storyBible: true, idea: true } } } });
  const bible = readStoryBible(ch?.book.storyBible);
  if (!ch?.content.trim() || !bible) return; // no Story Bible yet → nothing to keep consistent
  try {
    const { data } = await generateJSON<{ characters?: StoryCharacter[]; places?: StoryPlace[] }>({
      prompt: newEntitiesPrompt(bible, ch),
      schema: NEW_ENTITIES_SCHEMA,
      temperature: 0.1,
      maxTokens: 3000,
    });
    // Re-read inside a transaction: the author may have edited the Story Bible meanwhile.
    await db.$transaction(async (tx) => {
      const book = await tx.book.findUniqueOrThrow({ where: { id: ch.bookId }, select: { storyBible: true } });
      const current = readStoryBible(book.storyBible);
      if (!current) return;
      // A "new" character that is really one the author named (e.g. a second owl next to "Owl") is dropped
      const found = enforceAuthorNames({ ...EMPTY_BIBLE, characters: data.characters ?? [] }, ch.book.idea).bible.characters;
      const { bible: merged, added } = mergeNewEntities(current, { characters: found, places: data.places });
      if (added) await tx.book.update({ where: { id: ch.bookId }, data: { storyBible: merged } });
    });
  } catch (e) {
    console.warn(`[ghostwriting] new names for chapter ${chapterId} failed:`, (e as Error).message);
  }
}

const contentHash = (text: string) => createHash("sha1").update(text).digest("hex");

/**
 * The ~100-word recap of a written chapter (context for the next chapter).
 * Made after a chapter is written; if the text changed since (manual edit), it is made again.
 * Free and best-effort: returns "" if the AI is unavailable.
 */
export async function ensureRecap(chapterId: string): Promise<string> {
  const ch = await db.chapter.findUnique({ where: { id: chapterId }, select: { id: true, number: true, title: true, content: true, recap: true, recapHash: true } });
  if (!ch?.content.trim()) return "";
  const hash = contentHash(ch.content);
  if (ch.recap && ch.recapHash === hash) return ch.recap;
  try {
    const { text } = await generateText({ prompt: recapPrompt(ch), temperature: 0.3, maxTokens: 2000 });
    const recap = text.replace(/\s+/g, " ").trim().slice(0, 1500);
    if (recap) await db.chapter.updateMany({ where: { id: ch.id, content: ch.content }, data: { recap, recapHash: hash } });
    return recap;
  } catch (e) {
    console.warn(`[ghostwriting] recap for chapter ${ch.id} failed:`, (e as Error).message);
    return "";
  }
}

/** Room for the target length (+15%) plus headroom for "thinking" models, whose reasoning counts as output. */
const chapterMaxTokens = (targetWords: number) => Math.min(16000, Math.ceil(targetWords * 1.15 * 1.5) + 4000);

/** If a chapter is cut off by the token limit, ask the AI to continue at most this many times. */
const MAX_CONTINUATIONS = 2;

/** Markers the client looks for in the chapter stream. */
export const STREAM_ERROR_MARKER = "\n\n[[FP_ERROR]]";
/** "Throw away what you have shown so far; the full text follows." */
export const STREAM_RESET_MARKER = "[[FP_RESET]]";

const lastWords = (text: string, n: number) => text.trim().split(/\s+/).slice(-n).join(" ");
const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/**
 * Generate (or regenerate) one chapter and stream it to the browser.
 * Credits are taken before we start. If the AI stops because of the length limit, we ask it to
 * continue (max 2 times). A chapter is only saved when it is complete — otherwise the job fails
 * and the credits are refunded. Saving happens even if the user closes the page.
 */
export async function streamChapter(userId: string, chapterId: string, instructions?: string) {
  const chapter = await db.chapter.findFirst({ where: { id: chapterId, book: { userId } }, include: { book: true } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const { book } = chapter;
  const outline = await db.chapter.findMany({
    where: { bookId: book.id },
    orderBy: { number: "asc" },
    select: { id: true, number: true, title: true, summary: true, content: true },
  });
  const prev = outline.filter((c) => c.number < chapter.number && c.content.trim()).at(-1);
  const isFinal = chapter.number === Math.max(...outline.map((c) => c.number));
  const targetWords = chapterLength(book.chapterLength).words;
  const maxTokens = chapterMaxTokens(targetWords);

  const job = await startJob({
    userId,
    bookId: book.id,
    type: "ghostwriting.chapter",
    cost: CREDIT_COSTS["ghostwriting.chapter"],
    description: `Chapter ${chapter.number}: ${chapter.title}`.slice(0, 200),
    input: { chapterId, instructions: instructions ?? null, targetWords },
  });

  // Start the AI before returning, so "busy" errors become a normal JSON error (with refund).
  let started: Awaited<ReturnType<typeof streamText>>;
  try {
    const previousRecap = prev?.number === chapter.number - 1 ? await ensureRecap(prev.id) : undefined;
    const prompt = chapterPrompt({
      book,
      outline,
      chapter,
      previousRecap: previousRecap || undefined,
      previousEnding: prev?.number === chapter.number - 1 ? lastWords(prev.content, 300) : undefined,
      earlierEndings: outline
        .filter((c) => c.number < chapter.number && c.content.trim())
        .slice(-12)
        .map((c) => c.content.trim().slice(-180).replace(/\s+/g, " ")),
      targetWords,
      instructions: instructions?.slice(0, 1000),
    });
    started = await streamText({ system: GHOSTWRITER_SYSTEM, prompt, maxTokens });
  } catch (err) {
    await failJob(job.id, err);
    throw jobFailedError(err);
  }

  // Make the recap for the next chapter once the response is finished (free, best-effort).
  // …and add any new names from this chapter to the Story Bible.
  after(async () => {
    await ensureRecap(chapter.id);
    await addNewNamesToBible(chapter.id);
  });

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
      let shown = ""; // what the browser currently shows
      const show = (s: string) => {
        shown += s;
        send(s);
      };
      const reset = (s: string) => {
        shown = s;
        send(STREAM_RESET_MARKER + s);
      };

      const providers = [started.provider];
      let stream = started.stream;
      let text = "";
      try {
        for (let attempt = 0; ; attempt++) {
          let end: StreamEnd;
          let first = true;
          while (true) {
            const r = await stream.next();
            if (r.done) {
              end = r.value;
              break;
            }
            let piece = r.value;
            if (attempt > 0 && first) {
              // Join the continuation to the text: new paragraph if the AI started one, else a space.
              piece = (/^\s*\n/.test(piece) ? "\n\n" : " ") + piece.trimStart();
              if (!piece.trim()) continue;
            }
            first = false;
            text += piece;
            show(piece);
          }

          if (!end.truncated && isCompleteChapter(text)) break;
          if (attempt >= MAX_CONTINUATIONS) {
            throw new AIError(`Chapter still incomplete after ${MAX_CONTINUATIONS} continuations (cut off by limit: ${end.truncated})`, "BAD_OUTPUT");
          }
          console.warn(`[ghostwriting] chapter ${chapter.id} incomplete (truncated: ${end.truncated}) — asking to continue`);
          // Go back to the last full sentence and continue from there.
          const cut = lastSentenceEnd(text);
          if (cut > text.length * 0.5) text = text.slice(0, cut);
          text = text.trimEnd();
          reset(text);
          const cont = await streamText({
            system: GHOSTWRITER_SYSTEM,
            prompt: continuationPrompt({ book, chapter, isFinal, textSoFar: text, wordsSoFar: countWords(text), targetWords }),
            maxTokens,
          });
          providers.push(cont.provider);
          stream = cont.stream;
        }

        let final = stripTitleLine(text, chapter.title, chapter.number);
        // The AI sometimes starts by repeating the previous chapter's last lines — cut them off.
        if (prev?.number === chapter.number - 1) {
          const t = trimRepeatedOpening(final, prev.content);
          if (t.trimmed) console.warn(`[ghostwriting] chapter ${chapter.id}: removed an opening that repeated chapter ${prev.number}`);
          final = t.text;
        }
        if (!final) throw new AIError("Empty chapter", "BAD_OUTPUT");
        if (final !== shown.trim()) reset(final);

        await db.$transaction(async (tx) => {
          const current = await tx.chapter.findUniqueOrThrow({ where: { id: chapter.id }, select: { id: true, title: true, content: true } });
          await saveChapterVersion(tx, current, "regenerate");
          await tx.chapter.update({ where: { id: chapter.id }, data: { content: final } });
          await tx.book.update({ where: { id: book.id }, data: { status: "writing" } });
        });
        await completeJob(job.id, [...new Set(providers)].join("+"), final);
      } catch (err) {
        await failJob(job.id, err);
        send(STREAM_ERROR_MARKER + userMessage(err));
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
    },
  });
}
