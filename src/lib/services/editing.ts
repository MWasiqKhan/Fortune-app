import "server-only";
import { z } from "zod";
import { db } from "../db";
import { editingCost, EDITING_MAX_WORDS } from "../config";
import { AIError, generateText } from "../ai";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { EDIT_MODES, type EditMode } from "./prompts";
import { readStoryBible, storyBiblePrompt } from "../story-bible";

export const editInput = z
  .object({
    mode: z.enum(Object.keys(EDIT_MODES) as [EditMode, ...EditMode[]]),
    text: z.string().optional(),
    chapterId: z.string().optional(),
  })
  .refine((v) => Boolean(v.text?.trim()) || Boolean(v.chapterId), { message: "Paste some text or pick a chapter" });

export const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export async function runEdit(userId: string, input: z.infer<typeof editInput>) {
  let text = input.text?.trim() ?? "";
  let bookId: string | undefined;
  let bible = "";
  if (input.chapterId) {
    const chapter = await db.chapter.findFirst({ where: { id: input.chapterId, book: { userId } }, include: { book: { select: { storyBible: true } } } });
    if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
    if (!chapter.content.trim()) throw new AppError("That chapter is empty — generate or write it first.");
    text = chapter.content;
    bookId = chapter.bookId;
    bible = storyBiblePrompt(readStoryBible(chapter.book.storyBible));
  }

  const words = countWords(text);
  if (words > EDITING_MAX_WORDS) {
    throw new AppError(`Please edit at most ${EDITING_MAX_WORDS.toLocaleString()} words at a time (you sent ${words.toLocaleString()}).`);
  }
  const mode = EDIT_MODES[input.mode];
  const cost = editingCost(words);

  const result = await runJob(
    {
      userId,
      bookId,
      type: `editing.${input.mode}`,
      cost,
      description: `${mode.label} (${words.toLocaleString()} words)`,
      input: { mode: input.mode, words, chapterId: input.chapterId ?? null },
    },
    async () => {
      const { text: out, provider, truncated } = await generateText({
        system: mode.system,
        prompt: mode.prompt(text, { words, bible }),
        temperature: input.mode === "proofread" ? 0.2 : 0.6,
        maxTokens: Math.min(16000, Math.ceil(words * 2) + 1500),
      });
      // Never hand back a half-edited text (credits are refunded).
      if (truncated) throw new AIError(`Edit was cut off by the token limit (${words} words)`, "BAD_OUTPUT", provider);
      const cleaned = out.trim().replace(/^"""\s*/, "").replace(/\s*"""$/, "");
      return { result: cleaned, provider, preview: cleaned };
    },
  );

  return { original: text, result, cost, words, mode: input.mode };
}
