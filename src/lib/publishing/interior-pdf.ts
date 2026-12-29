import "server-only";
import path from "node:path";
import PDFDocument from "pdfkit";
import { BOOK_FONTS, TRIM_SIZES } from "../config";
import { toParagraphs, type BookContent, type BookPicture } from "./content";

const IN = 72; // PDF points per inch

// Fonts are shipped to Vercel via outputFileTracingIncludes in next.config.ts
export const fontPath = (file: string) => path.join(/* turbopackIgnore: true */ process.cwd(), "assets", "fonts", file);

/** Collect a pdfkit document into bytes. */
export function collect(doc: PDFKit.PDFDocument): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  return new Promise((resolve, reject) => {
    doc.on("end", () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on("error", reject);
  });
}

/**
 * Print-ready interior PDF (Amazon KDP paperback):
 * trim-size pages, embedded fonts, margins inside KDP's limits, title & copyright pages,
 * table of contents, chapters starting on right-hand pages, page numbers.
 */
export async function buildInteriorPdf(book: BookContent): Promise<{ pdf: Uint8Array; pageCount: number }> {
  const s = book.settings;
  const trim = TRIM_SIZES[s.trimSize];
  const W = trim.width * IN;
  const H = trim.height * IN;
  const font = BOOK_FONTS[s.font];
  // 0.75" sides are safe for books up to ~700 pages (KDP's inside-margin rule).
  const margins = { top: 0.75 * IN, bottom: 0.8 * IN, left: 0.75 * IN, right: 0.75 * IN };
  const textWidth = W - margins.left - margins.right;

  const doc = new PDFDocument({
    size: [W, H],
    margins,
    bufferPages: true,
    autoFirstPage: false,
    font: fontPath(font.regular),
    info: { Title: book.title, Author: book.author, Subject: book.subtitle, Creator: book.settings.publisherName || book.author },
  });
  const out = collect(doc);
  doc.registerFont("body", fontPath(font.regular));
  doc.registerFont("italic", fontPath(font.italic));
  doc.registerFont("bold", fontPath(font.bold));

  const noNumber = new Set<number>();
  const pageCount = () => doc.bufferedPageRange().count;
  const newPage = (numbered = true) => {
    doc.addPage();
    if (!numbered) noNumber.add(pageCount() - 1);
  };
  /** Start the next section on a right-hand (odd) page, adding a blank page if needed. */
  const newRightPage = (numbered = true) => {
    if (pageCount() % 2 === 1) newPage(false);
    newPage(numbered);
  };
  const center = (text: string, opts: PDFKit.Mixins.TextOptions = {}) =>
    doc.text(text, margins.left, doc.y, { width: textWidth, align: "center", ...opts });

  // --- Title page -----------------------------------------------------------
  newPage(false);
  doc.y = H * 0.3;
  doc.font("bold").fontSize(26);
  center(book.title);
  if (book.subtitle) {
    doc.moveDown(0.6).font("italic").fontSize(14);
    center(book.subtitle);
  }
  doc.font("body").fontSize(14);
  doc.y = H * 0.72;
  center(book.author);
  if (s.publisherName) {
    doc.fontSize(10);
    doc.y = H - margins.bottom - 20;
    center(s.publisherName);
  }

  // --- Copyright page -------------------------------------------------------
  newPage(false);
  doc.font("body").fontSize(8.5);
  const copyright = [
    `${book.title}${book.subtitle ? `: ${book.subtitle}` : ""}`,
    `Copyright © ${s.copyrightYear} ${book.author}. All rights reserved.`,
    "No part of this book may be reproduced in any form without written permission from the author, except for brief quotations in reviews.",
    ...(s.isbn ? [`ISBN: ${s.isbn}`] : []),
    ...(s.publisherName ? [`Published by ${s.publisherName}`] : []),
  ].join("\n\n");
  const copyHeight = doc.heightOfString(copyright, { width: textWidth });
  doc.text(copyright, margins.left, H - margins.bottom - copyHeight, { width: textWidth, align: "left" });

  // --- Dedication / epigraph ------------------------------------------------
  for (const text of [s.dedication, s.epigraph].map((t) => t.trim()).filter(Boolean)) {
    newRightPage(false);
    doc.y = H * 0.3;
    doc.font("italic").fontSize(s.fontSize + 1);
    center(text);
  }

  // --- Table of contents (filled in after we know the page numbers) ---------
  const tocPages: number[] = [];
  const tocLine = s.fontSize * 2;
  if (s.includeToc && book.chapters.length > 1 && !book.picture) {
    const firstPageLines = Math.floor((H - margins.bottom - (margins.top + 70)) / tocLine);
    const otherLines = Math.floor((H - margins.bottom - margins.top) / tocLine);
    const needed = 1 + Math.max(0, Math.ceil((book.chapters.length - firstPageLines) / otherLines));
    newRightPage(false);
    tocPages.push(pageCount() - 1);
    for (let i = 1; i < needed; i++) {
      newPage(false);
      tocPages.push(pageCount() - 1);
    }
  }

  // --- Chapters -------------------------------------------------------------
  const chapterStart: number[] = [];
  const firstBodyPage = pageCount(); // page numbers are shown from here on
  const lineGap = s.fontSize * 0.35;
  const textHeight = H - margins.top - margins.bottom;
  /** Draw a picture centred inside the box, keeping its shape. Returns the drawn height. */
  const picture = (p: BookPicture, top: number, maxW: number, maxH: number) => {
    const scale = Math.min(maxW / p.width, maxH / p.height);
    const w = p.width * scale;
    const h = p.height * scale;
    doc.image(Buffer.from(p.data), margins.left + (textWidth - w) / 2, top, { width: w, height: h });
    return h;
  };
  for (const ch of book.chapters) {
    // Full-page illustrations come on their own page(s) just before the chapter (on the left when chapters start on the right)
    for (const p of ch.pictures.filter((x) => x.placement === "full_page_before")) {
      if (s.chaptersStartRight && pageCount() % 2 === 0) newPage(false); // so the picture lands on a left page
      newPage(false);
      const h = Math.min(textHeight, (p.height / p.width) * textWidth);
      picture(p, margins.top + (textHeight - h) / 2, textWidth, textHeight);
    }
    if (s.chaptersStartRight) newRightPage();
    else newPage();
    chapterStart.push(pageCount() - 1);
    if (book.picture) {
      // Picture book page: the picture is on the facing page; the text sits large and centred
      for (const p of ch.pictures.filter((x) => x.placement === "after_title")) {
        const h = picture(p, margins.top, textWidth, H * 0.45);
        doc.y = margins.top + h + s.fontSize * 2;
      }
      if (!ch.pictures.some((x) => x.placement === "after_title")) doc.y = H * 0.3;
      doc.font("body").fontSize(s.fontSize * 1.4).fillColor("black");
      for (const para of toParagraphs(ch.content)) {
        if (para.kind === "break") continue;
        doc.text(para.text, margins.left, doc.y, { width: textWidth, align: "center", lineGap: lineGap * 1.5, paragraphGap: s.fontSize });
      }
      continue;
    }
    doc.y = H * 0.2;
    doc.font("body").fontSize(10).fillColor("#444444");
    center(`CHAPTER ${ch.number}`, { characterSpacing: 2 });
    doc.moveDown(0.5).font("bold").fontSize(Math.min(22, s.fontSize * 1.9)).fillColor("black");
    center(ch.title);
    doc.moveDown(2);
    // Pictures under the chapter title
    for (const p of ch.pictures.filter((x) => x.placement === "after_title")) {
      const h = picture(p, doc.y, textWidth, H * 0.35);
      doc.y += h + s.fontSize * 1.5;
    }
    doc.font("body").fontSize(s.fontSize);
    let first = true;
    for (const para of toParagraphs(ch.content)) {
      if (para.kind === "break") {
        doc.moveDown(0.6);
        center("* * *");
        doc.moveDown(0.6);
        first = true;
        continue;
      }
      const lead = first ? para.text.match(/^(\S+(?:\s+\S+){0,2})([\s\S]*)$/) : null;
      if (lead) {
        // First paragraph of a chapter / scene: no indent, first words in capitals (like a printed novel)
        // pdfkit drops leading spaces of a continued run, so the space goes at the end of the capitals
        doc.text(`${lead[1].toUpperCase()} `, margins.left, doc.y, { width: textWidth, align: "justify", lineGap, continued: Boolean(lead[2].trim()) });
        if (lead[2].trim()) doc.text(lead[2].trimStart(), { width: textWidth, align: "justify", lineGap });
      } else {
        doc.text(para.text, margins.left, doc.y, { width: textWidth, align: "justify", indent: first ? 0 : s.fontSize * 1.5, lineGap });
      }
      first = false;
    }
  }

  // --- Back matter ----------------------------------------------------------
  const backSection = (heading: string, body: string) => {
    if (!body.trim()) return;
    newRightPage();
    doc.y = H * 0.2;
    doc.font("bold").fontSize(18);
    center(heading);
    doc.moveDown(1.5).font("body").fontSize(s.fontSize);
    for (const para of toParagraphs(body)) doc.text(para.text, margins.left, doc.y, { width: textWidth, align: "justify", lineGap, paragraphGap: s.fontSize * 0.6 });
  };
  backSection("Acknowledgements", s.acknowledgements);
  backSection("About the Author", s.aboutAuthor);

  // --- Fill in the table of contents ---------------------------------------
  if (tocPages.length) {
    let tp = 0;
    doc.switchToPage(tocPages[0]);
    doc.y = margins.top + 20;
    doc.font("bold").fontSize(18);
    center("Contents");
    doc.y = margins.top + 70;
    doc.font("body").fontSize(s.fontSize);
    book.chapters.forEach((ch, i) => {
      if (doc.y + tocLine > H - margins.bottom) {
        doc.switchToPage(tocPages[++tp]);
        doc.y = margins.top;
      }
      const y = doc.y;
      const pageNo = String(chapterStart[i] + 1);
      const label = `${ch.number}.  ${ch.title}`;
      doc.text(label, margins.left, y, { width: textWidth - 40, lineBreak: false, ellipsis: true });
      doc.text(pageNo, margins.left, y, { width: textWidth, align: "right", lineBreak: false });
      doc.y = y + tocLine;
    });
  }

  // --- Page numbers + running headers (author on left pages, title on right pages)
  const total = pageCount();
  for (let i = firstBodyPage; i < total; i++) {
    if (noNumber.has(i) || chapterStart.includes(i)) continue; // chapter opening pages stay clean
    doc.switchToPage(i);
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0; // writing inside the margin must not add a new page
    doc.font("body").fontSize(9).fillColor("#333333");
    doc.text(String(i + 1), 0, H - 0.5 * IN, { width: W, align: "center", lineBreak: false });
    if (s.runningHeaders && !book.picture) {
      const label = ((i + 1) % 2 === 0 ? book.author : book.title).toUpperCase();
      doc.font("body").fontSize(7.5).fillColor("#444444");
      doc.text(label, margins.left, 0.45 * IN, { width: textWidth, align: "center", lineBreak: false, ellipsis: true, characterSpacing: 1.2 });
    }
    doc.page.margins.bottom = bottom;
  }

  doc.end();
  return { pdf: await out, pageCount: total };
}
