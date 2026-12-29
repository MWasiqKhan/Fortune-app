import "server-only";
import { db } from "../db";
import { CREDIT_COSTS, TRIM_SIZES } from "../config";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { chapterEnding, isCompleteChapter } from "../chapter-check";
import { loadBookContent, publishingFingerprint } from "../publishing/content";
import { buildInteriorPdf } from "../publishing/interior-pdf";
import { buildPrintCoverPdf, coverDimensions } from "../publishing/cover-pdf";
import { buildInteriorDocx } from "../publishing/docx";
import { buildEpub } from "../publishing/epub";
import { getOwnedBook } from "./ghostwriting";

/** KDP paperback limits (white paper). */
export const KDP_MIN_PAGES = 24;
export const KDP_MAX_PAGES = 828;

/** Written chapters whose last sentence is not finished — these block building the files. */
export async function incompleteChapters(bookId: string) {
  const chapters = await db.chapter.findMany({
    where: { bookId, NOT: { content: "" } },
    orderBy: { number: "asc" },
    select: { id: true, number: true, title: true, content: true },
  });
  return chapters.filter((c) => !isCompleteChapter(c.content)).map((c) => ({ id: c.id, number: c.number, title: c.title, ending: chapterEnding(c.content, 40) }));
}

/** The author's own uploaded manuscript is never blocked for an unusual last line — only AI-written books are. */
export const blocksBuild = (book: { status: string }, bad: unknown[]) => bad.length > 0 && book.status !== "imported";

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * Build all publishing files at once: EPUB (ebook), print interior PDF, print cover PDF.
 * The cover PDF depends on the page count of the interior (spine width).
 */
export async function buildPublishingFiles(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const bad = await incompleteChapters(bookId);
  if (blocksBuild(book, bad)) {
    const list = bad.map((c) => `Chapter ${c.number} ("${c.title}") ends with "${c.ending}"`).join("; ");
    throw new AppError(
      `${bad.length === 1 ? "A chapter is" : `${bad.length} chapters are`} not finished: ${list}. Open ${bad.length === 1 ? "it" : "them"} and regenerate or finish the last sentence, then build again. No credits were taken.`,
      400,
      "INCOMPLETE_CHAPTER",
    );
  }
  const fingerprint = await publishingFingerprint(bookId);
  const content = await loadBookContent(bookId);
  if (content.chapters.length === 0) throw new AppError("Write at least one chapter first.");
  if (!content.author.trim()) throw new AppError("Add the author name on the Manuscript page first.");

  return runJob(
    { userId, bookId, type: "publishing.epubPdf", cost: CREDIT_COSTS["publishing.epubPdf"], description: `Publishing files: ${book.title}` },
    async () => {
      const { pdf, pageCount } = await buildInteriorPdf(content);
      const paper = content.settings.paper;
      const [coverPdf, ingramPdf, epub, docx] = await Promise.all([
        buildPrintCoverPdf(content, pageCount, { platform: "kdp", paper }),
        buildPrintCoverPdf(content, pageCount, { platform: "ingram", paper }),
        buildEpub(content),
        buildInteriorDocx(content),
      ]);
      const trim = TRIM_SIZES[content.settings.trimSize];
      const dims = coverDimensions(content.settings.trimSize, pageCount, "kdp", paper);
      const ingram = coverDimensions(content.settings.trimSize, pageCount, "ingram", paper);
      const meta = {
        pageCount,
        trimSize: content.settings.trimSize,
        trimLabel: trim.label,
        coverWidthIn: dims.widthIn,
        coverHeightIn: dims.heightIn,
        spineIn: dims.spineIn,
        paper,
        ingramWidthIn: ingram.widthIn,
        ingramSpineIn: ingram.spineIn,
        fingerprint, // what the files were built from — compared on the Publish page
      };

      const [epubFile, interiorFile, coverFile, ingramFile, docxFile] = await Promise.all([
        addBookFile({ userId, bookId, kind: "epub", data: epub, mime: "application/epub+zip", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "interior_pdf", data: pdf, mime: "application/pdf", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "print_cover_pdf", data: coverPdf, mime: "application/pdf", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "ingram_cover_pdf", data: ingramPdf, mime: "application/pdf", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "interior_docx", data: docx, mime: DOCX_MIME, replace: true, meta }),
      ]);
      return {
        result: { epub: epubFile.id, interior: interiorFile.id, cover: coverFile.id, ingramCover: ingramFile.id, docx: docxFile.id, ...meta },
        provider: null,
        preview: `${pageCount} pages, ${trim.label}`,
      };
    },
  );
}
