import "server-only";
import { createHash } from "node:crypto";
import { db } from "../db";
import { readSettings, type BookSettings } from "../book-settings";
import { isPictureBook } from "../config";
import { readStoredFile } from "../storage";
import type { MarketingKitData } from "../services/prompts";
import { personalize, stripMarkdown } from "../marketing-text";

/** An illustration placed in the book (see Illustration.placement). */
export type BookPicture = { id: string; placement: "after_title" | "full_page_before"; data: Uint8Array; mime: string; width: number; height: number };

/** Everything needed to build the publishing files for one book. */
export type BookContent = {
  id: string;
  title: string;
  subtitle: string;
  author: string;
  settings: BookSettings;
  /** Picture book: each "chapter" is one page — no chapter headings or contents list in the files */
  picture: boolean;
  chapters: { number: number; title: string; content: string; pictures: BookPicture[] }[];
  blurb: string;
  cover?: { data: Uint8Array; mime: string };
  /** The author's own finished cover images in full resolution ("I already have a cover"), used for print. */
  ownFront?: Uint8Array;
  ownBack?: Uint8Array;
  ownSpine?: Uint8Array;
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
      illustrations: { where: { NOT: { placement: "none" }, currentFileId: { not: null } }, orderBy: { order: "asc" }, select: { chapterId: true, placement: true, currentFileId: true } },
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
        il: book.illustrations,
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

  // Placed illustrations (current version of each), grouped by chapter
  const placed = await db.illustration.findMany({
    where: { bookId, chapterId: { not: null }, NOT: { placement: "none" }, currentFileId: { not: null } },
    orderBy: { order: "asc" },
  });
  const pictures = new Map<string, BookPicture[]>();
  for (const ill of placed) {
    const file = await db.bookFile.findUnique({ where: { id: ill.currentFileId! } });
    if (!file) continue;
    const meta = (file.meta ?? {}) as { width?: number; height?: number };
    const list = pictures.get(ill.chapterId!) ?? [];
    list.push({
      id: ill.id,
      placement: ill.placement === "full_page_before" ? "full_page_before" : "after_title",
      data: await readStoredFile(file.storageKey),
      mime: file.mime,
      width: meta.width ?? 1600,
      height: meta.height ?? 2400,
    });
    pictures.set(ill.chapterId!, list);
  }

  let cover: BookContent["cover"];
  if (book.coverFileId) {
    const file = await db.bookFile.findUnique({ where: { id: book.coverFileId } });
    if (file) cover = { data: await readStoredFile(file.storageKey), mime: file.mime };
  }

  const own = async (fileId: string) => {
    if (!fileId) return undefined;
    const f = await db.bookFile.findFirst({ where: { id: fileId, bookId } });
    return f ? readStoredFile(f.storageKey) : undefined;
  };
  const [ownFront, ownBack, ownSpine] = await Promise.all([own(settings.ownFrontId), own(settings.ownBackId), own(settings.ownSpineId)]);

  return {
    id: book.id,
    title: book.title,
    subtitle: book.subtitle,
    author: book.authorName,
    settings,
    picture: isPictureBook(book),
    chapters: book.chapters.map((c) => ({ number: c.number, title: c.title, content: c.content, pictures: pictures.get(c.id) ?? [] })),
    blurb: stripMarkdown(backCoverBlurb(book, settings, kit)),
    cover,
    ownFront,
    ownBack,
    ownSpine,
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
