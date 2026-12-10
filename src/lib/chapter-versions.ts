import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

/** How many old versions of each chapter we keep. */
export const MAX_CHAPTER_VERSIONS = 10;

export type VersionReason = "regenerate" | "edit" | "manual" | "restore";

/**
 * Save the chapter's CURRENT text as a version, before it is replaced.
 * Empty chapters are skipped. Only the newest MAX_CHAPTER_VERSIONS are kept.
 */
export async function saveChapterVersion(tx: Tx | typeof db, chapter: { id: string; title: string; content: string }, reason: VersionReason) {
  if (!chapter.content.trim()) return;
  await tx.chapterVersion.create({ data: { chapterId: chapter.id, title: chapter.title, content: chapter.content, reason } });
  const old = await tx.chapterVersion.findMany({
    where: { chapterId: chapter.id },
    orderBy: { createdAt: "desc" },
    skip: MAX_CHAPTER_VERSIONS,
    select: { id: true },
  });
  if (old.length) await tx.chapterVersion.deleteMany({ where: { id: { in: old.map((v) => v.id) } } });
}
