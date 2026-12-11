import "server-only";
import JSZip from "jszip";
import { AppError } from "./errors";

/**
 * Manuscript import (Stage 4): read an author's own manuscript (.docx, .txt or .md) and split it
 * into chapters, so every service (formatting, cover, audiobook, marketing, KDP files) can work on it.
 */

export const IMPORT_MAX_BYTES = 4 * 1024 * 1024; // Vercel request bodies are limited to 4.5 MB
const MAX_WORDS = 250_000;
const MAX_CHAPTERS = 80;

const decode = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");

/**
 * Word (.docx) → plain text. Headings (Title / Heading 1–2 styles) come out as "# " lines so the
 * chapter split can find them; every other paragraph is separated by a blank line.
 */
async function docxText(data: ArrayBuffer): Promise<string> {
  let xml: string | undefined;
  try {
    xml = await (await JSZip.loadAsync(data)).file("word/document.xml")?.async("string");
  } catch {
    // not a zip
  }
  if (!xml) throw new AppError("This file could not be read as a Word document. Save it as .docx (not .doc) and try again.");
  const out: string[] = [];
  for (const [, inner] of xml.matchAll(/<w:p[ >]([\s\S]*?)<\/w:p>/g)) {
    const style = /<w:pStyle w:val="([^"]+)"/.exec(inner)?.[1] ?? "";
    // Text runs, tabs and line breaks, in order
    let text = "";
    for (const m of inner.matchAll(/<w:t(?: [^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>/g)) {
      text += m[1] !== undefined ? decode(m[1]) : m[0].startsWith("<w:tab") ? "\t" : "\n";
    }
    text = text.trim();
    if (!text) continue;
    out.push(/^(Title|Heading1|Heading2|berschrift1|Titre1)$/i.test(style.replace(/\s/g, "")) ? `# ${text}` : text);
  }
  return out.join("\n\n");
}

/** Read the uploaded file as text. */
export async function readManuscript(file: File): Promise<string> {
  if (file.size > IMPORT_MAX_BYTES) throw new AppError("The file is too big (max 4 MB). Remove pictures from the document and try again.");
  const name = file.name.toLowerCase();
  let text: string;
  if (name.endsWith(".docx")) text = await docxText(await file.arrayBuffer());
  else if (name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".markdown")) text = await file.text();
  else throw new AppError("Please upload a Word (.docx), text (.txt) or Markdown (.md) file.");
  text = text.replace(/\r\n?/g, "\n").replace(/ /g, " ").trim();
  if (text.split(/\s+/).length < 50) throw new AppError("The file has almost no text. Please check you chose the right file.");
  if (text.split(/\s+/).length > MAX_WORDS) throw new AppError(`The manuscript is too long (max ${MAX_WORDS.toLocaleString("en-US")} words).`);
  return text;
}

const NUMBER_WORDS = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty";
/** "Chapter 3", "CHAPTER THREE: The Storm", "Ch. 12 — Home", "Prologue", "Epilogue" */
const CHAPTER_LINE = new RegExp(`^(?:#{1,3}\\s*)?(?:(?:chapter|ch\\.)\\s+(?:\\d+|[ivxlc]+|${NUMBER_WORDS})\\b.*|prologue\\b.*|epilogue\\b.*)$`, "i");

/** "Chapter 3: The Storm" → "The Storm"; "Chapter 3" → "Chapter 3". */
function chapterTitle(line: string) {
  const clean = line.replace(/^#{1,3}\s*/, "").trim();
  const rest = clean.replace(new RegExp(`^(?:chapter|ch\\.)\\s+(?:\\d+|[ivxlc]+|${NUMBER_WORDS})\\b\\s*[:.\\-–—]?\\s*`, "i"), "").trim();
  return (rest || clean).slice(0, 300);
}

/**
 * Split the text into chapters at "Chapter …" lines, or else at "# " headings. Text before the
 * first chapter (title page, copyright…) is dropped when it is short, kept as "Opening" when long.
 * No chapter marks at all → the whole text is one chapter.
 */
export function splitChapters(text: string, fallbackTitle: string): { title: string; content: string }[] {
  const lines = text.split("\n");
  const isChapterLine = (l: string) => l.trim().length <= 120 && CHAPTER_LINE.test(l.trim());
  const isHeading = (l: string) => /^#{1,2}\s+\S/.test(l.trim()) && l.trim().length <= 120;
  const marks = lines.some(isChapterLine) ? isChapterLine : lines.filter(isHeading).length >= 2 ? isHeading : null;
  if (!marks) return [{ title: fallbackTitle, content: text.replace(/^#{1,3}\s+/gm, "") }];

  const chapters: { title: string; content: string }[] = [];
  let current: { title: string; lines: string[] } = { title: "", lines: [] };
  const push = () => {
    const content = current.lines.join("\n").replace(/^#{1,3}\s+/gm, "").replace(/\n{3,}/g, "\n\n").trim();
    if (!current.title) {
      // Before the first chapter: keep only a real opening (not a title page)
      if (content.split(/\s+/).length >= 300) chapters.push({ title: "Opening", content });
    } else if (content) chapters.push({ title: current.title, content });
  };
  for (const line of lines) {
    if (marks(line)) {
      push();
      current = { title: chapterTitle(line), lines: [] };
    } else current.lines.push(line);
  }
  push();
  // A first "chapter" of a few words is the book's title heading, not a chapter
  if (chapters.length > 1 && chapters[0].content.split(/\s+/).length < 50) chapters.shift();
  if (chapters.length === 0) return [{ title: fallbackTitle, content: text }];
  if (chapters.length > MAX_CHAPTERS) throw new AppError(`Found ${chapters.length} chapters — the most we can import is ${MAX_CHAPTERS}.`);
  return chapters;
}
