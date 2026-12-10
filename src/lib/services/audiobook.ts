import "server-only";
import { db } from "../db";
import { CREDIT_COSTS, NARRATOR_VOICES } from "../config";
import { synthesizeSpeech } from "../ai";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { readSettings } from "../book-settings";

const voiceOrDefault = (id: string | undefined, fallback: string) => NARRATOR_VOICES.find((v) => v.id === id)?.id ?? fallback;

/** Narrate one chapter to MP3 (replaces any older narration of that chapter). */
export async function narrateChapter(userId: string, chapterId: string, voiceId?: string) {
  const chapter = await db.chapter.findFirst({ where: { id: chapterId, book: { userId } }, include: { book: true } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  if (!chapter.content.trim()) throw new AppError("This chapter is empty — write it first.");
  const settings = readSettings(chapter.book.settings);
  const voice = voiceOrDefault(voiceId, settings.narratorVoice);

  return runJob(
    {
      userId,
      bookId: chapter.bookId,
      type: "audiobook.chapter",
      cost: CREDIT_COSTS["audiobook.perChapter"],
      description: `Audiobook: chapter ${chapter.number}`,
      input: { chapterId, voice },
    },
    async () => {
      const text = `Chapter ${chapter.number}. ${chapter.title}.\n\n${chapter.content}`;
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
      return { result: { fileId: file.id, seconds: audio.seconds }, provider: audio.provider, preview: `${audio.seconds}s of audio` };
    },
  );
}

/** A short voice sample so the author can pick a narrator. */
export async function previewVoice(userId: string, voiceId: string) {
  const voice = voiceOrDefault(voiceId, NARRATOR_VOICES[0].id);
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
