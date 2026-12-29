import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { deleteStoredFile, saveFile } from "./storage";

export type FileKind =
  | "cover_art"
  | "cover_front"
  | "epub"
  | "interior_pdf"
  | "print_cover_pdf" // Amazon KDP full-wrap paperback cover
  | "ingram_cover_pdf" // IngramSpark full-wrap paperback cover
  | "interior_docx" // formatted manuscript as Word
  | "audio_chapter"
  | "illustration" // a version of a scene picture (meta.illustrationId)
  | "character_ref" // a character reference image (meta.characterId)
  | "illustration_print"; // 300 DPI PNG of a scene picture, made on request

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/epub+zip": "epub",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "audio/mpeg": "mp3",
};

/**
 * Store bytes and record them as a BookFile.
 * `replace: true` removes older files of the same kind (for that chapter) so we keep only the latest.
 */
export async function addBookFile(opts: {
  userId: string;
  bookId: string;
  chapterId?: string;
  kind: FileKind;
  data: Uint8Array;
  mime: string;
  meta?: Prisma.InputJsonValue;
  replace?: boolean;
}) {
  const key = await saveFile(`books/${opts.bookId}/${opts.kind}`, EXT[opts.mime] ?? "bin", opts.data, opts.mime);
  if (opts.replace) {
    const old = await db.bookFile.findMany({ where: { bookId: opts.bookId, kind: opts.kind, chapterId: opts.chapterId ?? null } });
    await db.bookFile.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
    await Promise.all(old.map((o) => deleteStoredFile(o.storageKey)));
  }
  return db.bookFile.create({
    data: {
      userId: opts.userId,
      bookId: opts.bookId,
      chapterId: opts.chapterId,
      kind: opts.kind,
      storageKey: key,
      mime: opts.mime,
      size: opts.data.byteLength,
      meta: opts.meta,
    },
  });
}

/** Public-to-the-owner URL for a file (served by /api/files/[id] with an ownership check). */
export const fileUrl = (id: string, download = false) => `/api/files/${id}${download ? "?download=1" : ""}`;
