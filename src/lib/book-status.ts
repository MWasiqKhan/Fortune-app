import "server-only";
import { db } from "./db";

export type BookStatus = { label: string; tone: "new" | "progress" | "done" | "attention" };

/**
 * The status shown on book cards, worked out from the real state of the book
 * (the old saved `status` text was only set by a few actions and went out of date).
 */
export async function bookStatuses(bookIds: string[]): Promise<Map<string, BookStatus>> {
  const [all, written, files, books, pictures] = await Promise.all([
    db.chapter.groupBy({ by: ["bookId"], where: { bookId: { in: bookIds } }, _count: { _all: true } }),
    db.chapter.groupBy({ by: ["bookId"], where: { bookId: { in: bookIds }, NOT: { content: "" } }, _count: { _all: true } }),
    db.bookFile.groupBy({ by: ["bookId"], where: { bookId: { in: bookIds }, kind: "epub" }, _count: { _all: true } }),
    db.book.findMany({ where: { id: { in: bookIds } }, select: { id: true, coverFileId: true } }),
    db.illustration.groupBy({ by: ["bookId"], where: { bookId: { in: bookIds } }, _count: { _all: true } }),
  ]);
  const count = (rows: { bookId: string; _count: { _all: number } }[], id: string) => rows.find((r) => r.bookId === id)?._count._all ?? 0;
  const out = new Map<string, BookStatus>();
  for (const id of bookIds) {
    const total = count(all, id);
    const done = count(written, id);
    const hasFiles = count(files, id) > 0;
    const hasCover = Boolean(books.find((b) => b.id === id)?.coverFileId);
    out.set(
      id,
      total === 0
        ? { label: "Idea — no outline yet", tone: "new" }
        : done === 0
          ? { label: `Outlined · ${total} chapters`, tone: "progress" }
          : done < total
            ? { label: `Writing · ${done} of ${total} chapters`, tone: "progress" }
            : hasFiles
              ? { label: "Files ready", tone: "done" }
              : count(pictures, id) > 0
                ? { label: "Illustrating", tone: "progress" }
                : !hasCover
                  ? { label: "Needs a cover", tone: "attention" }
                  : { label: "Manuscript written", tone: "done" },
    );
  }
  return out;
}

/** Badge tone for each status (see components/ui/Badge). */
export const STATUS_TONE = { new: "neutral", progress: "warning", done: "success", attention: "danger" } as const;
/** Badge classes (kept for pages that render a plain <span>). */
export const STATUS_CLASS: Record<BookStatus["tone"], string> = {
  new: "badge-neutral",
  progress: "badge-warning",
  done: "badge-success",
  attention: "badge-danger",
};
