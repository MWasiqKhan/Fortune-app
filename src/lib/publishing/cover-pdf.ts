import "server-only";
import PDFDocument from "pdfkit";
import { BOOK_FONTS, TRIM_SIZES } from "../config";
import type { BookContent } from "./content";
import { collect, fontPath } from "./interior-pdf";
import { toPrintResolution } from "../ai/image";

const IN = 72;
const BLEED = 0.125 * IN;
/** KDP spine width per page for white paper (inches). */
const SPINE_PER_PAGE_WHITE = 0.002252;
/** KDP only allows spine text on books with more than 79 pages. */
export const MIN_PAGES_FOR_SPINE_TEXT = 80;

export function coverDimensions(trimSize: keyof typeof TRIM_SIZES, pageCount: number) {
  const trim = TRIM_SIZES[trimSize];
  const spineIn = pageCount * SPINE_PER_PAGE_WHITE;
  return {
    widthIn: 2 * trim.width + spineIn + 0.25,
    heightIn: trim.height + 0.25,
    spineIn,
  };
}

/**
 * Full-wrap paperback cover for Amazon KDP: back + spine + front on one sheet, with 0.125" bleed.
 * Front = the user's finished cover image. Back = blurb on the cover colour, with space left for the barcode.
 */
export async function buildPrintCoverPdf(book: BookContent, pageCount: number): Promise<Uint8Array> {
  const s = book.settings;
  const trim = TRIM_SIZES[s.trimSize];
  const tw = trim.width * IN;
  const th = trim.height * IN;
  const spine = pageCount * SPINE_PER_PAGE_WHITE * IN;
  const W = 2 * tw + spine + 2 * BLEED;
  const H = th + 2 * BLEED;
  const font = BOOK_FONTS[s.font];

  const doc = new PDFDocument({ size: [W, H], margin: 0, font: fontPath(font.regular), info: { Title: `${book.title} — cover`, Author: book.author } });
  const out = collect(doc);
  doc.registerFont("body", fontPath(font.regular));
  doc.registerFont("bold", fontPath(font.bold));
  doc.registerFont("italic", fontPath(font.italic));

  // Background for back + spine (and front if there's no image)
  doc.rect(0, 0, W, H).fill(s.coverColor);

  // --- Front --------------------------------------------------------------
  const frontX = BLEED + tw + spine;
  const frontW = tw + BLEED;
  if (book.cover) {
    doc.save();
    doc.rect(frontX, 0, frontW, H).clip();
    // Print needs 300 pixels per inch: upscale the front image to the exact front panel size (incl. bleed)
    const front = await toPrintResolution(book.cover.data, frontW / IN, H / IN);
    doc.image(Buffer.from(front), frontX, 0, { cover: [frontW, H], align: "center", valign: "center" });
    doc.restore();
  } else {
    doc.fillColor(s.coverTextColor).font("bold").fontSize(30);
    doc.text(book.title, frontX + 0.5 * IN, H * 0.25, { width: tw - IN, align: "center" });
    doc.font("body").fontSize(16).text(book.author, frontX + 0.5 * IN, H * 0.78, { width: tw - IN, align: "center" });
  }

  // --- Spine --------------------------------------------------------------
  if (pageCount >= MIN_PAGES_FOR_SPINE_TEXT) {
    const cx = BLEED + tw + spine / 2;
    const cy = H / 2;
    const size = Math.min(13, spine * 0.55);
    const label = `${book.title}     ${book.author}`;
    doc.save();
    doc.rotate(90, { origin: [cx, cy] });
    doc.fillColor(s.coverTextColor).font("bold").fontSize(size);
    doc.text(label, cx - th * 0.4, cy - size * 0.6, { width: th * 0.8, align: "center", lineBreak: false, ellipsis: true });
    doc.restore();
  }

  // --- Back ---------------------------------------------------------------
  const pad = 0.6 * IN;
  const backX = BLEED + pad;
  const backW = tw - 2 * pad;
  doc.fillColor(s.coverTextColor).font("bold").fontSize(16);
  doc.text(book.title, backX, BLEED + 0.8 * IN, { width: backW, align: "center" });
  doc.moveDown(1).font("body").fontSize(11);
  doc.text(book.blurb, backX, doc.y, { width: backW, align: "justify", lineGap: 3, height: th * 0.55, ellipsis: true });
  doc.moveDown(1).font("italic").fontSize(11);
  doc.text(book.author, backX, doc.y, { width: backW, align: "center" });

  // Barcode area — KDP prints the barcode here, so keep it white and empty (2" × 1.2").
  doc.rect(BLEED + tw - 0.25 * IN - 2 * IN, H - BLEED - 0.25 * IN - 1.2 * IN, 2 * IN, 1.2 * IN).fill("#ffffff");

  doc.end();
  return out;
}
