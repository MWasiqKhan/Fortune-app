/**
 * Is a chapter finished? A complete chapter ends with sentence-ending punctuation,
 * optionally followed by closing quotes/brackets:  .  !  ?  …  "  ”  ’
 * A dash right before a closing quote also counts (interrupted dialogue: "Wait—”).
 * Used by chapter generation, the publishing check and the admin "Content check".
 */
const COMPLETE_ENDING = /(?:[.!?…]|[—–-](?=["”’'»]))["”’'»)\]*_]*$/;

export function isCompleteChapter(text: string) {
  const t = text.trim();
  return t.length > 0 && COMPLETE_ENDING.test(t);
}

/** The last few words, for messages like: Chapter 1 ends with "…sometimes a". */
export const chapterEnding = (text: string, chars = 60) => {
  const t = text.trim().replace(/\s+/g, " ");
  return t.length > chars ? `…${t.slice(-chars)}` : t;
};

/** Index just after the last complete sentence (0 if none). */
export function lastSentenceEnd(text: string) {
  const re = /[.!?…]["”’'»)\]]*(?=\s)/g;
  let end = 0;
  for (let m; (m = re.exec(text)); ) end = m.index + m[0].length;
  return end;
}

/** Remove a first line that just repeats the chapter title (e.g. "Chapter 3: The Storm" or "The Storm"). */
export function stripTitleLine(text: string, title: string, number: number) {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const lines = text.trimStart().split("\n");
  const first = norm(lines[0].replace(/^#+\s*/, "").replace(/^\*+|\*+$/g, ""));
  const t = norm(title);
  const isTitle =
    first.length > 0 &&
    first.length <= t.length + 20 &&
    (first === t || first === `chapter ${number}` || first === `chapter ${number} ${t}` || (first.startsWith("chapter ") && first.endsWith(t)));
  return isTitle ? lines.slice(1).join("\n").trimStart() : text.trim();
}

const normWords = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/** How much of `a`'s words also appear in `b` (0–1). */
export function wordOverlap(a: string, b: string) {
  const wa = normWords(a);
  if (wa.length === 0) return 0;
  const wb = new Set(normWords(b));
  return wa.filter((w) => wb.has(w)).length / wa.length;
}

/**
 * If a new chapter starts by repeating (or closely paraphrasing) the previous chapter's last lines,
 * remove those opening sentences. Checks at most the first 3 sentences / ~400 characters.
 */
export function trimRepeatedOpening(text: string, previousContent: string): { text: string; trimmed: boolean } {
  const tail = previousContent.trim().slice(-600);
  if (!tail) return { text, trimmed: false };
  let out = text.trimStart();
  let removed = 0;
  for (let i = 0; i < 3 && removed < 400; i++) {
    const m = /^[\s\S]*?[.!?…]["”’'»)\]]*(?=\s|$)/.exec(out);
    if (!m) break;
    const sentence = m[0];
    const words = normWords(sentence);
    if (words.length < 5) break;
    const repeated = normWords(tail).join(" ").includes(words.join(" ")) || wordOverlap(sentence, tail) >= 0.8;
    if (!repeated) break;
    out = out.slice(sentence.length).trimStart();
    removed += sentence.length;
  }
  // Never cut away a real chapter by mistake
  if (removed === 0 || out.length < text.length * 0.8) return { text, trimmed: false };
  return { text: out, trimmed: true };
}
