import "server-only";
import { db } from "./db";
import { unitWords } from "./config";

export type JourneyStep = {
  title: string;
  hint: string; // what this step does / current status
  href: string;
  done: boolean;
  optional?: boolean;
};

/** Everything the journey needs about a book (one query, see `loadJourneyBooks`). */
type JourneyBook = {
  id: string;
  status: string;
  authorName: string;
  coverFileId: string | null;
  chapterLength: string;
  chapters: { id: string; content: string }[];
  files: { kind: string }[];
  _count: { marketingKits: number; illustrations: number };
};

export const journeyInclude = {
  chapters: { orderBy: { number: "asc" as const }, select: { id: true, content: true } },
  files: { where: { kind: { in: ["epub", "audio_chapter"] } }, select: { kind: true } },
  _count: { select: { marketingKits: true, illustrations: true } },
};

/**
 * The road from idea to published book: 9 steps (Outline, Write, Edit, Manuscript, Cover, Files,
 * Marketing, Illustrations, Audiobook). Imported manuscripts get one "Imported ✓" step instead of Outline + Write.
 */
export function journeySteps(book: JourneyBook): JourneyStep[] {
  const base = `/books/${book.id}`;
  const u = unitWords(book);
  const written = book.chapters.filter((c) => c.content.trim());
  const narrated = book.files.filter((f) => f.kind === "audio_chapter").length;
  const hasFiles = book.files.some((f) => f.kind === "epub");
  const imported = book.status === "imported";

  const writing: JourneyStep[] = imported
    ? [{ title: "Imported ✓", hint: `${written.length} ${u.many} from your manuscript`, href: `${base}#chapters`, done: true }]
    : [
        {
          title: "Outline",
          hint: book.chapters.length ? `${book.chapters.length} ${u.many} planned` : `Plan your ${u.many} with AI`,
          href: `${base}#chapters`,
          done: book.chapters.length > 0,
        },
        {
          title: `Write ${u.many}`,
          hint: book.chapters.length ? `${written.length} of ${book.chapters.length} written` : "After the outline",
          href: `${base}#chapters`,
          done: book.chapters.length > 0 && written.length === book.chapters.length,
        },
      ];

  return [
    ...writing,
    {
      title: "Edit & polish",
      hint: `Proofread / line edit ${u.many}`,
      href: written[0] ? `/editing?chapter=${written[0].id}` : "/editing",
      done: false,
      optional: true,
    },
    {
      title: "Manuscript & format",
      hint: book.authorName ? `By ${book.authorName} · front & back pages` : "Author name, dedication, book size",
      href: `${base}/manuscript`,
      done: Boolean(book.authorName),
    },
    { title: "Cover", hint: book.coverFileId ? "Cover ready" : "AI artwork or your own image", href: `${base}/cover`, done: Boolean(book.coverFileId) },
    { title: "Publishing files", hint: hasFiles ? "EPUB + print PDFs ready" : "EPUB, print PDF, KDP guide", href: `${base}/publish`, done: hasFiles },
    {
      title: "Marketing kit",
      hint: book._count.marketingKits ? "Kit ready" : "Blurb, keywords, posts, emails",
      href: `${base}/marketing`,
      done: book._count.marketingKits > 0,
    },
    {
      title: "Illustrations",
      hint: book._count.illustrations ? `${book._count.illustrations} pictures` : "Pictures with characters that stay the same",
      href: `${base}/illustrations`,
      done: book._count.illustrations > 0,
      optional: true,
    },
    {
      title: "Audiobook",
      hint: written.length ? `${narrated} of ${written.length} ${u.many} narrated` : "AI narrator, MP3 per chapter",
      href: `${base}/audiobook`,
      done: written.length > 0 && narrated >= written.length,
      optional: true,
    },
  ];
}

/** The step to do next: the first unfinished required step, else the first unfinished optional one. */
export function nextStep(steps: JourneyStep[]) {
  return steps.find((s) => !s.done && !s.optional) ?? steps.find((s) => !s.done && s.title !== "Edit & polish") ?? null;
}

/** Load books with what the journey needs. */
export function loadJourneyBooks(userId: string, take?: number) {
  return db.book.findMany({ where: { userId }, orderBy: { updatedAt: "desc" }, take, include: journeyInclude });
}
