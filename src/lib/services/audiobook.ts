import "server-only";
import { db } from "../db";
import { audiobookCost, CREDIT_COSTS, isPictureBook, NARRATOR_VOICES } from "../config";
import { synthesizeSpeech } from "../ai";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { readSettings } from "../book-settings";

const isVoice = (id: string | null | undefined) => NARRATOR_VOICES.some((v) => v.id === id);
export const voiceLabel = (id: string | null | undefined) => NARRATOR_VOICES.find((v) => v.id === id)?.label ?? "";

/**
 * The ONE narrator of a book's audiobook. Books narrated before the narrator lock existed have no
 * `audiobookVoice` yet: then the voice of the earliest narrated chapter counts, and is saved (Round 3 B.6).
 */
export async function audiobookNarrator(book: { id: string; audiobookVoice: string | null }): Promise<string | null> {
  if (isVoice(book.audiobookVoice)) return book.audiobookVoice;
  const files = await db.bookFile.findMany({ where: { bookId: book.id, kind: "audio_chapter" }, select: { meta: true, chapter: { select: { number: true } } } });
  const first = files
    .map((f) => ({ number: f.chapter?.number ?? Infinity, voice: (f.meta as { voice?: string } | null)?.voice }))
    .filter((f) => isVoice(f.voice))
    .sort((a, b) => a.number - b.number)[0];
  if (!first?.voice) return null;
  await db.book.updateMany({ where: { id: book.id, audiobookVoice: null }, data: { audiobookVoice: first.voice } });
  return first.voice;
}

/** Exactly what the narrator reads for a chapter (the price is based on its length). */
// Picture books: just the page text (page labels are not part of the book)
export const narrationText = (ch: { number: number; title: string; content: string }, picture = false) =>
  picture ? ch.content.trim() : `Chapter ${ch.number}. ${ch.title}.\n\n${ch.content.trim()}`;

/** Credits to narrate this chapter. */
export const narrationCost = (ch: { number: number; title: string; content: string }, picture = false) => audiobookCost(narrationText(ch, picture).length);

/**
 * Narrate one chapter to MP3 (replaces any older narration of that chapter).
 * One audiobook = one narrator: the first narrated chapter sets `book.audiobookVoice`, and
 * any other voice is refused until the author switches the whole book (setAudiobookVoice).
 */
export async function narrateChapter(userId: string, chapterId: string, voiceId?: string) {
  const chapter = await db.chapter.findFirst({ where: { id: chapterId, book: { userId } }, include: { book: true } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  if (!chapter.content.trim()) throw new AppError("This chapter is empty — write it first.");
  const { book } = chapter;
  const locked = await audiobookNarrator(book);
  const voice = isVoice(voiceId) ? voiceId! : (locked ?? readSettings(book.settings).narratorVoice);
  if (locked && voice !== locked) {
    throw new AppError(
      `This audiobook is narrated by "${voiceLabel(locked)}". To use "${voiceLabel(voice)}", re-narrate all chapters with the new voice.`,
      409,
      "VOICE_MISMATCH",
    );
  }
  const text = narrationText(chapter, isPictureBook(book));

  return runJob(
    {
      userId,
      bookId: chapter.bookId,
      type: "audiobook.chapter",
      cost: audiobookCost(text.length),
      description: `Audiobook chapter ${chapter.number}`,
      input: { chapterId, voice, chars: text.length },
    },
    async () => {
      const audio = await synthesizeSpeech({ text, voiceId: voice });
      const n = String(chapter.number).padStart(2, "0");
      const safeTitle = chapter.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 50);
      const file = await addBookFile({
        userId,
        bookId: chapter.bookId,
        chapterId,
        kind: "audio_chapter",
        data: audio.mp3,
        mime: "audio/mpeg",
        replace: true,
        meta: { seconds: audio.seconds, voice, provider: audio.provider, filename: `${n} - ${safeTitle || "Chapter"}.mp3` },
      });
      // The first narrated chapter decides the narrator of the whole audiobook.
      if (!locked) await db.book.updateMany({ where: { id: book.id, audiobookVoice: null }, data: { audiobookVoice: voice } });
      return { result: { fileId: file.id, seconds: audio.seconds }, provider: audio.provider, preview: `${audio.seconds}s of audio` };
    },
  );
}

/**
 * Change the narrator of the whole audiobook (free). The author has confirmed that all chapters
 * will be narrated again with this voice; chapters with the old voice are flagged until redone.
 */
export async function setAudiobookVoice(userId: string, bookId: string, voiceId: string) {
  if (!isVoice(voiceId)) throw new AppError("Unknown narrator voice.");
  const book = await db.book.findFirst({ where: { id: bookId, userId }, select: { id: true, settings: true } });
  if (!book) throw new AppError("Book not found.", 404, "NOT_FOUND");
  await db.book.update({
    where: { id: bookId },
    data: { audiobookVoice: voiceId, settings: { ...readSettings(book.settings), narratorVoice: voiceId as never } },
  });
}

/** A short voice sample so the author can pick a narrator. */
export async function previewVoice(userId: string, voiceId: string) {
  const voice = isVoice(voiceId) ? voiceId : NARRATOR_VOICES[0].id;
  return runJob(
    { userId, type: "audiobook.preview", cost: CREDIT_COSTS["audiobook.preview"], description: "Narrator voice sample", input: { voice } },
    async () => {
      const audio = await synthesizeSpeech({
        text: "Hello! I'm one of the narrators who can read your book. The lighthouse had been dark for eleven years, until the night it began to glow again.",
        voiceId: voice,
      });
      return { result: audio.mp3, provider: audio.provider, preview: "voice sample" };
    },
  );
}

/**
 * How long narration really takes: seconds per 1,000 characters, averaged over the last 20
 * finished chapters (all users). Used for the time estimate on the audiobook page.
 */
export async function narrationSpeed() {
  const jobs = await db.job.findMany({
    where: { type: "audiobook.chapter", status: "SUCCEEDED" },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { createdAt: true, updatedAt: true, input: true },
  });
  const rates = jobs
    .map((j) => {
      const chars = Number((j.input as { chars?: number } | null)?.chars);
      const seconds = (j.updatedAt.getTime() - j.createdAt.getTime()) / 1000;
      return chars > 500 && seconds > 5 ? (seconds / chars) * 1000 : NaN;
    })
    .filter((r) => Number.isFinite(r));
  // Fallback from testing: a ~17,500-character chapter took about 2.5 minutes
  if (rates.length < 3) return 9;
  rates.sort((a, b) => a - b);
  return rates[Math.floor(rates.length / 2)]; // median — one slow day doesn't skew it
}
