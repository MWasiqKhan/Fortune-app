import "server-only";
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  SectionType,
  TextRun,
  type ISectionOptions,
} from "docx";
import { TRIM_SIZES } from "../config";
import { toParagraphs, type BookContent } from "./content";

const TW = 1440; // Word measures in twips: 1440 per inch
const pt = (n: number) => Math.round(n * 2); // docx font sizes are half-points

/** Word cannot embed our OFL fonts, so the .docx uses the closest font every computer already has. */
const WORD_FONT: Record<string, string> = { crimson: "Garamond", gentium: "Georgia" };

/**
 * Formatted manuscript as a Word document, laid out like the print PDF: trim-size pages, title and
 * copyright pages, dedication, contents, chapters (on right-hand pages if chosen), running headers
 * (author left, title right) and page numbers. KDP and IngramSpark both accept it, and the author can
 * keep editing it in Word.
 */
export async function buildInteriorDocx(book: BookContent): Promise<Uint8Array> {
  const s = book.settings;
  const trim = TRIM_SIZES[s.trimSize];
  const font = WORD_FONT[s.font] ?? "Georgia";
  const size = pt(s.fontSize);
  const page = {
    size: { width: Math.round(trim.width * TW), height: Math.round(trim.height * TW) },
    margin: { top: 0.75 * TW, bottom: 0.8 * TW, left: 0.75 * TW, right: 0.75 * TW, header: 0.4 * TW, footer: 0.4 * TW, gutter: 0.125 * TW },
  };
  const center = (text: string, opts: { size?: number; bold?: boolean; italics?: boolean; before?: number; after?: number; caps?: boolean; spacing?: number } = {}) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: opts.before ?? 0, after: opts.after ?? 0 },
      children: [new TextRun({ text, size: opts.size ?? size, bold: opts.bold, italics: opts.italics, allCaps: opts.caps, characterSpacing: opts.spacing })],
    });
  const gap = (twips: number) => new Paragraph({ spacing: { before: Math.round(twips) } });
  const breakPage = () => new Paragraph({ children: [new PageBreak()] });
  const plain = (children: Paragraph[]): ISectionOptions => ({ properties: { page, titlePage: false }, children });

  // --- Front matter: no headers, no page numbers ----------------------------
  const front: Paragraph[] = [
    gap(trim.height * TW * 0.22),
    center(book.title, { size: pt(26), bold: true }),
    ...(book.subtitle ? [center(book.subtitle, { size: pt(14), italics: true, before: 200 })] : []),
    gap(trim.height * TW * 0.3),
    center(book.author, { size: pt(14) }),
    ...(s.publisherName ? [center(s.publisherName, { size: pt(10), before: 600 })] : []),
    breakPage(),
    gap(trim.height * TW * 0.45),
    ...[
      `${book.title}${book.subtitle ? `: ${book.subtitle}` : ""}`,
      `Copyright © ${s.copyrightYear} ${book.author}. All rights reserved.`,
      "No part of this book may be reproduced in any form without written permission from the author, except for brief quotations in reviews.",
      ...(s.isbn ? [`ISBN: ${s.isbn}`] : []),
      ...(s.publisherName ? [`Published by ${s.publisherName}`] : []),
    ].map((t) => new Paragraph({ spacing: { after: 160 }, children: [new TextRun({ text: t, size: pt(8.5) })] })),
  ];
  for (const text of [s.dedication, s.epigraph].map((t) => t.trim()).filter(Boolean)) {
    front.push(breakPage(), gap(trim.height * TW * 0.25), center(text, { italics: true, size: pt(s.fontSize + 1) }));
  }
  if (s.includeToc && book.chapters.length > 1 && !book.picture) {
    front.push(breakPage(), center("Contents", { size: pt(18), bold: true, after: 400 }));
    for (const ch of book.chapters) front.push(new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: `${ch.number}.  ${chapterTitle(ch)}`, size })] }));
  }

  // --- Running headers (author on left pages, title on right pages) + page numbers
  const header = (text: string) =>
    new Header({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text, size: pt(8.5), allCaps: true, characterSpacing: 30, color: "444444" })] })] });
  const footer = () => new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: pt(9) })] })] });
  const empty = () => new Header({ children: [new Paragraph({})] });
  const bodyProps = (type: (typeof SectionType)[keyof typeof SectionType]): ISectionOptions["properties"] => ({ page, titlePage: true, type });
  const decor = s.runningHeaders
    ? { headers: { default: header(book.title), even: header(book.author), first: empty() }, footers: { default: footer(), even: footer(), first: new Footer({ children: [new Paragraph({})] }) } }
    : { headers: { default: empty(), first: empty() }, footers: { default: footer(), even: footer(), first: new Footer({ children: [new Paragraph({})] }) } };
  const startType = s.chaptersStartRight ? SectionType.ODD_PAGE : SectionType.NEXT_PAGE;

  const body = (text: string, first: boolean) =>
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { line: 300, after: 0 },
      indent: first ? undefined : { firstLine: Math.round(s.fontSize * 1.5 * 20) },
      children: first ? leadIn(text, size) : [new TextRun({ text, size })],
    });

  const chapters: ISectionOptions[] = book.chapters.map((ch) => {
    const kids: Paragraph[] = book.picture
      ? [gap(trim.height * TW * 0.25)]
      : [
          gap(trim.height * TW * 0.12),
          center(`Chapter ${ch.number}`, { size: pt(10), caps: true, spacing: 40 }),
          new Paragraph({ heading: HeadingLevel.HEADING_1, alignment: AlignmentType.CENTER, spacing: { before: 120, after: 600 }, children: [new TextRun({ text: chapterTitle(ch), font, size: pt(Math.min(22, s.fontSize * 1.9)), bold: true, color: "000000" })] }),
        ];
    let first = true;
    const paras = toParagraphs(ch.content);
    for (const [i, para] of paras.entries()) {
      if (i === paras.length - 1 && /^(the end|fin)[.!]?$/i.test(para.text.trim())) {
        kids.push(center(para.text.trim(), { caps: true, spacing: 60, before: 600 }));
        continue;
      }
      if (para.kind === "break") {
        kids.push(center("* * *", { before: 200, after: 200 }));
        first = true;
        continue;
      }
      kids.push(book.picture ? center(para.text, { size: pt(s.fontSize * 1.4), after: 240 }) : body(para.text, first));
      first = false;
    }
    return { properties: bodyProps(startType), ...decor, children: kids };
  });

  const back = (heading: string, text: string): ISectionOptions[] =>
    text.trim()
      ? [{ properties: bodyProps(startType), ...decor, children: [gap(trim.height * TW * 0.12), center(heading, { size: pt(18), bold: true, after: 400 }), ...toParagraphs(text).map((p) => new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 160, line: 300 }, children: [new TextRun({ text: p.text, size })] }))] }]
      : [];

  const doc = new Document({
    creator: book.author || "Author",
    title: book.title,
    evenAndOddHeaderAndFooters: true,
    styles: { default: { document: { run: { font, size } } } },
    sections: [plain(front), ...chapters, ...back("Acknowledgements", s.acknowledgements), ...back("About the Author", s.aboutAuthor)],
  });
  return new Uint8Array(await Packer.toBuffer(doc));
}

/** Chapter title without a leading "Chapter 3:" (the heading above it already says "Chapter 3"). */
function chapterTitle(ch: { number: number; title: string }) {
  return ch.title.replace(/^chapter\s+[\w-]+\s*[:.\-–—]?\s*/i, "").trim() || ch.title;
}

/** First paragraph of a chapter: no indent and the first words in capitals, like a printed novel. */
function leadIn(text: string, size: number) {
  const m = text.match(/^(\S+(?:\s+\S+){0,2})([\s\S]*)$/);
  if (!m) return [new TextRun({ text, size })];
  return [new TextRun({ text: m[1], size, allCaps: true, characterSpacing: 10 }), new TextRun({ text: m[2], size })];
}
