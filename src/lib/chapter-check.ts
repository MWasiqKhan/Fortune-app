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
