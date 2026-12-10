import "server-only";
import { CREDIT_COSTS, TRIM_SIZES } from "../config";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { loadBookContent } from "../publishing/content";
import { buildInteriorPdf } from "../publishing/interior-pdf";
import { buildPrintCoverPdf, coverDimensions } from "../publishing/cover-pdf";
import { buildEpub } from "../publishing/epub";
import { getOwnedBook } from "./ghostwriting";

/** KDP paperback limits (white paper). */
export const KDP_MIN_PAGES = 24;
export const KDP_MAX_PAGES = 828;

/**
 * Build all publishing files at once: EPUB (ebook), print interior PDF, print cover PDF.
 * The cover PDF depends on the page count of the interior (spine width).
 */
export async function buildPublishingFiles(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const content = await loadBookContent(bookId);
  if (content.chapters.length === 0) throw new AppError("Write at least one chapter first.");
  if (!content.author.trim()) throw new AppError("Add the author name on the Manuscript page first.");

  return runJob(
    { userId, bookId, type: "publishing.epubPdf", cost: CREDIT_COSTS["publishing.epubPdf"], description: `Publishing files: ${book.title}` },
    async () => {
      const { pdf, pageCount } = await buildInteriorPdf(content);
      const [coverPdf, epub] = await Promise.all([buildPrintCoverPdf(content, pageCount), buildEpub(content)]);
      const trim = TRIM_SIZES[content.settings.trimSize];
      const dims = coverDimensions(content.settings.trimSize, pageCount);
      const meta = { pageCount, trimSize: content.settings.trimSize, trimLabel: trim.label, coverWidthIn: dims.widthIn, coverHeightIn: dims.heightIn, spineIn: dims.spineIn };

      const [epubFile, interiorFile, coverFile] = await Promise.all([
        addBookFile({ userId, bookId, kind: "epub", data: epub, mime: "application/epub+zip", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "interior_pdf", data: pdf, mime: "application/pdf", replace: true, meta }),
        addBookFile({ userId, bookId, kind: "print_cover_pdf", data: coverPdf, mime: "application/pdf", replace: true, meta }),
      ]);
      return {
        result: { epub: epubFile.id, interior: interiorFile.id, cover: coverFile.id, ...meta },
        provider: null,
        preview: `${pageCount} pages, ${trim.label}`,
      };
    },
  );
}
