import "server-only";
import { createHash } from "node:crypto";
import { db } from "../db";
import { readSettings, type BookSettings } from "../book-settings";
import { readStoredFile } from "../storage";
import type { MarketingKitData } from "../services/prompts";
import { personalize, stripMarkdown } from "../marketing-text";

/** Everything needed to build the publishing files for one book. */
export type BookContent = {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  settings: BookSettings;
  chapters: { number: number; title: string; content: string }[];
  blurb: string;
  cover?: { data: Uint8Array; mime: string };
};

/** Back-cover text: the author's own text, else the kit's blurb (cleaned), else the idea. */
function backCoverBlurb(book: { title: string; authorName: string; idea: string }, settings: BookSettings, kit?: MarketingKitData) {
  return settings.backCoverText.trim() || (kit?.blurb ? personalize(stripMarkdown(kit.blurb), book) : "") || book.idea;
}

/**
 * A hash of everything that goes INTO the publishing files (chapters, title/subtitle/author, print
 * settings, cover, back-cover text). Saved with the files when they are built; if it differs later,
 * the files are out of date. Narrator voice etc. are left out on purpose — they don't change the files.
 */
export async function publishingFingerprint(bookId: string) {
  const book = await db.book.findUniqueOrThrow({
    where: { id: bookId },
    include: {
      chapters: { where: { NOT: { content: "" } }, orderBy: { number: "asc" }, select: { number: true, title: true, content: true } },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  const settings = readSettings(book.settings);
  const printSettings: Partial<BookSettings> = { ...settings };
  delete printSettings.narratorVoice;
  delete printSettings.titleCaseDismissed;
  const kit = book.marketingKits[0]?.data as MarketingKitData | undefined;
  return createHash("sha1")
    .update(
      JSON.stringify({
        t: book.title,
        s: book.subtitle,
        a: book.authorName,
        p: printSettings,
        c: book.coverFileId,
        b: backCoverBlurb(book, settings, kit),
        ch: book.chapters,
      }),
    )
    .digest("hex");
}

export async function loadBookContent(bookId: string): Promise<BookContent> {
  const book = await db.book.findUniqueOrThrow({
    where: { id: bookId },
    include: {
      chapters: { where: { NOT: { content: "" } }, orderBy: { number: "asc" } },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  const settings = readSettings(book.settings);
  const kit = book.marketingKits[0]?.data as MarketingKitData | undefined;

  let cover: BookContent["cover"];
  if (book.coverFileId) {
    const file = await db.bookFile.findUnique({ where: { id: book.coverFileId } });
    if (file) cover = { data: await readStoredFile(file.storageKey), mime: file.mime };
  }

  return {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    author: book.authorName,
    settings,
    chapters: book.chapters.map((c) => ({ number: c.number, title: c.title, content: c.content })),
    blurb: stripMarkdown(backCoverBlurb(book, settings, kit)),
    cover,
  };
}

/** Split chapter text into paragraphs (markdown removed). Lines like "***" or "* * *" become scene breaks. */
export function toParagraphs(text: string): { kind: "p" | "break"; text: string }[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    // Markdown like *Title* or **bold** must never be printed in the book
    .map((p) => (/^([*#~-]\s*){3,}$/.test(p) ? { kind: "break" as const, text: "* * *" } : { kind: "p" as const, text: stripMarkdown(p).trim() }))
    .filter((p) => p.text);
}
