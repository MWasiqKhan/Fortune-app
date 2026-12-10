import "server-only";
import { db } from "../db";
import { readSettings, type BookSettings } from "../book-settings";
import { readStoredFile } from "../storage";
import type { MarketingKitData } from "../services/prompts";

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
    blurb: settings.backCoverText.trim() || kit?.blurb || book.idea,
    cover,
  };
}

/** Split chapter text into paragraphs. Lines like "***" or "* * *" become scene breaks. */
export function toParagraphs(text: string): { kind: "p" | "break"; text: string }[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .map((p) => (/^([*#~-]\s*){3,}$/.test(p) ? { kind: "break" as const, text: "* * *" } : { kind: "p" as const, text: p }));
}
