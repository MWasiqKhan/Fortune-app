import "server-only";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { db } from "../db";
import { CREDIT_COSTS } from "../config";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { loadBookContent } from "../publishing/content";
import { buildInteriorDocx } from "../publishing/docx";
import { getOwnedBook } from "./ghostwriting";

export type ExportFormat = "docx" | "md";

const paragraphs = (text: string) =>
  text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

function toMarkdown(title: string, chapters: { number: number; title: string; content: string }[]) {
  return [`# ${title}`, "", ...chapters.flatMap((c) => [`## Chapter ${c.number}: ${c.title}`, "", c.content.trim(), ""])].join("\n");
}

/** Plain text (e.g. an edited text from the Editing studio) as a simple Word document. Free. */
export async function textToDocx(title: string, text: string) {
  const doc = new Document({
    title: title || "Edited text",
    styles: { default: { document: { run: { font: "Georgia", size: 24 } } } },
    sections: [
      {
        children: paragraphs(text).map((p) => new Paragraph({ children: [new TextRun(p)], spacing: { after: 200, line: 360 } })),
      },
    ],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

export async function exportBook(userId: string, bookId: string, format: ExportFormat) {
  const book = await getOwnedBook(userId, bookId);
  const chapters = await db.chapter.findMany({ where: { bookId, NOT: { content: "" } }, orderBy: { number: "asc" } });
  if (chapters.length === 0) throw new AppError("This book has no written chapters yet.");

  const safeName = book.title.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "book";

  return runJob(
    {
      userId,
      bookId,
      type: "publishing.export",
      cost: CREDIT_COSTS["publishing.export"],
      description: `Export .${format}: ${book.title}`,
      input: { format, chapters: chapters.length },
    },
    async () => {
      const file =
        format === "md"
          ? { data: new TextEncoder().encode(toMarkdown(book.title, chapters)), type: "text/markdown; charset=utf-8" }
          : {
              // Laid out like the print interior (trim size, headers, page numbers), not a raw manuscript
              data: await buildInteriorDocx(await loadBookContent(bookId)),
              type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            };
      return { result: { ...file, filename: `${safeName}.${format}` }, provider: null, preview: `${chapters.length} chapters` };
    },
  );
}
