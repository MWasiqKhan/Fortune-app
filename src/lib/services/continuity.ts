import "server-only";
import { db } from "../db";
import { CREDIT_COSTS } from "../config";
import { generateJSON } from "../ai";
import { AIError } from "../ai/types";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { trimRepeatedOpening, wordOverlap } from "../chapter-check";
import { readStoryBible, storyBiblePrompt, type StoryBible } from "../story-bible";
import { getOwnedBook } from "./ghostwriting";
import { CONTINUITY_SCHEMA, continuityPrompt } from "./prompts";

export type ContinuityIssue = {
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  type: "name" | "place" | "contradiction" | "repeat" | "ending";
  quote: string;
  problem: string;
  fix: string;
};
export type ContinuityReport = { checkedAt: string; issues: ContinuityIssue[]; notChecked: number[] };

type Ch = { id: string; number: number; title: string; content: string };

// Words that often start a sentence in front of a name ("When Maya…") — not part of the name.
const LEADING = new Set(
  "the a an and but or so then when while as if in on at to of for from with by after before because her his their our my your its this that these those mr mrs ms miss dr old young little aunt uncle grandma grandpa granny".split(
    " ",
  ),
);
const NAME_SEQ = /\p{Lu}[\p{L}’'-]+(?:\s+\p{Lu}[\p{L}’'-]+)+/gu;
const lower = (s: string) => s.toLowerCase();
const tokens = (s: string) =>
  lower(s)
    .split(/[^\p{L}’'-]+/u)
    .filter((t) => t.length >= 3);

/**
 * FREE check, no AI: multi-word names in the text that look like a CHANGED version of a Story Bible
 * name — they share one word but not the other ("Willow Bay" vs "Willow Cove", "Margaret Smith" vs
 * "Margaret Marsh"). It can't catch a completely different name (e.g. "Clara") — the AI check does.
 */
export function localNameCheck(bible: StoryBible | null, chapters: Ch[]): ContinuityIssue[] {
  const issues: ContinuityIssue[] = [];
  if (bible) {
    const known = [
      ...bible.characters.map((c) => ({ name: c.name, kind: "name" as const })),
      ...bible.places.map((p) => ({ name: p.name, kind: "place" as const })),
    ].filter((k) => k.name.trim().split(/\s+/).length >= 2);
    const knownNames = new Set([...bible.characters, ...bible.places].map((k) => lower(k.name)));

    for (const ch of chapters) {
      const seen = new Set<string>();
      for (const m of ch.content.matchAll(NAME_SEQ)) {
        const words = m[0].split(/\s+/);
        while (words.length && LEADING.has(lower(words[0]))) words.shift();
        if (words.length < 2) continue;
        const cand = words.join(" ");
        const lc = lower(cand);
        if (seen.has(lc) || knownNames.has(lc)) continue;
        if ([...knownNames].some((k) => k.includes(lc) || lc.includes(k))) continue; // "Maya Lopez's" / part of a known name
        const ct = tokens(cand);
        for (const k of known) {
          const kt = tokens(k.name);
          const shared = ct.filter((t) => kt.includes(t));
          if (shared.length === 0 || shared.length === Math.max(ct.length, kt.length)) continue;
          seen.add(lc);
          issues.push({
            chapterId: ch.id,
            chapterNumber: ch.number,
            chapterTitle: ch.title,
            type: k.kind,
            quote: cand,
            problem: `"${cand}" looks like a different version of "${k.name}" from the Story Bible.`,
            fix: `If it is the same ${k.kind === "place" ? "place" : "person"}, change it to "${k.name}". If it is new, add it to the Story Bible.`,
          });
          break;
        }
      }
    }
  }

  // Openings that repeat the previous chapter's last lines, and endings that sound alike
  for (let i = 1; i < chapters.length; i++) {
    const prev = chapters[i - 1];
    const ch = chapters[i];
    if (prev.number === ch.number - 1 && trimRepeatedOpening(ch.content, prev.content).trimmed) {
      issues.push({
        chapterId: ch.id,
        chapterNumber: ch.number,
        chapterTitle: ch.title,
        type: "repeat",
        quote: ch.content.trim().slice(0, 120),
        problem: `The chapter starts by repeating the end of chapter ${prev.number}.`,
        fix: "Delete the repeated first lines or regenerate the chapter.",
      });
    }
  }
  const ending = (c: Ch) => c.content.trim().slice(-220);
  for (let i = 0; i < chapters.length; i++) {
    for (let j = 0; j < i; j++) {
      if (wordOverlap(ending(chapters[i]), ending(chapters[j])) >= 0.75) {
        issues.push({
          chapterId: chapters[i].id,
          chapterNumber: chapters[i].number,
          chapterTitle: chapters[i].title,
          type: "repeat",
          quote: `…${ending(chapters[i]).slice(-120)}`,
          problem: `The ending is almost the same as the ending of chapter ${chapters[j].number}.`,
          fix: "Rewrite the last paragraph so each chapter ends differently.",
        });
        break;
      }
    }
  }
  return issues;
}

async function writtenChapters(bookId: string) {
  return db.chapter.findMany({ where: { bookId, NOT: { content: "" } }, orderBy: { number: "asc" }, select: { id: true, number: true, title: true, content: true } });
}

/** The free check, for the Publish page. */
export async function quickContinuityCheck(bookId: string) {
  const book = await db.book.findUniqueOrThrow({ where: { id: bookId }, select: { storyBible: true } });
  return localNameCheck(readStoryBible(book.storyBible), await writtenChapters(bookId));
}

/**
 * Paid check ("Check continuity" on the book page): every chapter is read by the AI against the
 * Story Bible, plus the free checks. The result is saved on the book.
 */
export async function runContinuityCheck(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const chapters = await writtenChapters(bookId);
  if (chapters.length === 0) throw new AppError("Write at least one chapter first.");
  const bible = readStoryBible(book.storyBible);
  const biblePrompt = storyBiblePrompt(bible);
  const total = Math.max(chapters.at(-1)!.number, await db.chapter.count({ where: { bookId } }));

  return runJob(
    {
      userId,
      bookId,
      type: "ghostwriting.continuity",
      cost: CREDIT_COSTS["ghostwriting.continuity"],
      description: `Continuity check: ${book.title}`,
      input: { chapters: chapters.length },
    },
    async () => {
      const issues: ContinuityIssue[] = localNameCheck(bible, chapters);
      const notChecked: number[] = [];
      const providers = new Set<string>();
      let next = 0;
      const worker = async () => {
        while (next < chapters.length) {
          const i = next++;
          const ch = chapters[i];
          const prev = chapters[i - 1];
          try {
            const { data, provider } = await generateJSON<{ issues?: Partial<ContinuityIssue>[] }>({
              prompt: continuityPrompt({
                bible: biblePrompt,
                chapter: ch,
                total,
                previousEnding: prev?.number === ch.number - 1 ? prev.content.trim().slice(-600) : undefined,
              }),
              schema: CONTINUITY_SCHEMA,
              temperature: 0.1,
              maxTokens: 4000,
            });
            providers.add(provider);
            for (const it of data.issues ?? []) {
              const type = (["name", "place", "contradiction", "repeat", "ending"] as const).find((t) => t === it.type) ?? "contradiction";
              if (!it.problem) continue;
              issues.push({
                chapterId: ch.id,
                chapterNumber: ch.number,
                chapterTitle: ch.title,
                type,
                quote: String(it.quote ?? "").slice(0, 300),
                problem: String(it.problem).slice(0, 400),
                fix: String(it.fix ?? "").slice(0, 400),
              });
            }
          } catch (e) {
            console.warn(`[continuity] chapter ${ch.id} not checked:`, (e as Error).message);
            notChecked.push(ch.number);
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, chapters.length) }, worker));
      if (notChecked.length === chapters.length) throw new AIError("Continuity check failed for every chapter", "UNAVAILABLE");

      // One entry per chapter + quote, sorted by chapter
      const unique = issues.filter((x, i) => issues.findIndex((y) => y.chapterId === x.chapterId && lower(y.quote) === lower(x.quote) && y.type === x.type) === i);
      unique.sort((a, b) => a.chapterNumber - b.chapterNumber);
      const report: ContinuityReport = { checkedAt: new Date().toISOString(), issues: unique, notChecked: notChecked.sort((a, b) => a - b) };
      await db.book.update({ where: { id: bookId }, data: { continuityReport: report } });
      return { result: report, provider: [...providers].join("+") || null, preview: `${unique.length} issue(s)` };
    },
  );
}
