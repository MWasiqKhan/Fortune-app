import "server-only";
import PDFDocument from "pdfkit";
import { BOOK_FONTS, TRIM_SIZES } from "../config";
import type { BookContent } from "./content";
import { collect, fontPath } from "./interior-pdf";
import { toPrintResolution } from "../ai/image";

const IN = 72;
const BLEED = 0.125 * IN;
/** KDP only allows spine text on books with more than 79 pages. */
export const MIN_PAGES_FOR_SPINE_TEXT = 80;

export type PrintPlatform = "kdp" | "ingram";
export type Paper = "white" | "cream";

/**
 * Spine width per page (inches). KDP: white 0.002252", cream 0.0025".
 * IngramSpark (their spine calculator): white 50 lb ≈ 0.002252", cream 55 lb ≈ 0.00263" (thicker paper).
 * Both use a 0.125" bleed on every side.
 */
const SPINE_PER_PAGE: Record<PrintPlatform, Record<Paper, number>> = {
  kdp: { white: 0.002252, cream: 0.0025 },
  ingram: { white: 0.002252, cream: 0.00263 },
};
export const PLATFORM_LABEL: Record<PrintPlatform, string> = { kdp: "Amazon KDP", ingram: "IngramSpark" };

export function spineWidthIn(pageCount: number, platform: PrintPlatform = "kdp", paper: Paper = "white") {
  return pageCount * SPINE_PER_PAGE[platform][paper];
}

export function coverDimensions(trimSize: keyof typeof TRIM_SIZES, pageCount: number, platform: PrintPlatform = "kdp", paper: Paper = "white") {
  const trim = TRIM_SIZES[trimSize];
  const spineIn = spineWidthIn(pageCount, platform, paper);
  return {
    widthIn: 2 * trim.width + spineIn + 0.25,
    heightIn: trim.height + 0.25,
    spineIn,
  };
}

export type PrintCoverOptions = {
  platform?: PrintPlatform;
  paper?: Paper;
  /** Front image to use instead of book.cover (e.g. the author's own finished cover in full resolution). */
  front?: Uint8Array;
  /** The author's own back-cover image. Without it the back is the blurb on the cover colour. */
  back?: Uint8Array;
  /** Leave the white barcode box on the back (KDP and IngramSpark print the ISBN barcode there). */
  barcode?: boolean;
  /** Print title + author on the spine (only when the book is thick enough). */
  spineText?: boolean;
};

/**
 * Full-wrap paperback cover (Amazon KDP or IngramSpark): back + spine + front on one sheet, with 0.125" bleed.
 * Front = the user's finished cover image. Back = their own image, or the blurb on the cover colour,
 * with space left for the barcode.
 */
export async function buildPrintCoverPdf(book: BookContent, pageCount: number, opts: PrintCoverOptions = {}): Promise<Uint8Array> {
  const s = book.settings;
  const platform = opts.platform ?? "kdp";
  const paper = opts.paper ?? s.paper;
  const trim = TRIM_SIZES[s.trimSize];
  const tw = trim.width * IN;
  const th = trim.height * IN;
  const spine = spineWidthIn(pageCount, platform, paper) * IN;
  const W = 2 * tw + spine + 2 * BLEED;
  const H = th + 2 * BLEED;
  const font = BOOK_FONTS[s.font];

  const doc = new PDFDocument({ size: [W, H], margin: 0, font: fontPath(font.regular), info: { Title: `${book.title} — ${PLATFORM_LABEL[platform]} cover`, Author: book.author } });
  const out = collect(doc);
  doc.registerFont("body", fontPath(font.regular));
  doc.registerFont("bold", fontPath(font.bold));
  doc.registerFont("italic", fontPath(font.italic));

  // Background for back + spine (and front if there's no image)
  doc.rect(0, 0, W, H).fill(s.coverColor);

  /** Place an image over a panel (incl. bleed) at 300 pixels per inch. */
  const panel = async (data: Uint8Array, x: number, w: number) => {
    doc.save();
    doc.rect(x, 0, w, H).clip();
    const img = await toPrintResolution(data, w / IN, H / IN);
    doc.image(Buffer.from(img), x, 0, { cover: [w, H], align: "center", valign: "center" });
    doc.restore();
  };

  // --- Front --------------------------------------------------------------
  const frontX = BLEED + tw + spine;
  const frontW = tw + BLEED;
  const front = opts.front ?? book.ownFront ?? book.cover?.data;
  const back = opts.back ?? book.ownBack;
  if (front) {
    await panel(front, frontX, frontW);
  } else {
    doc.fillColor(s.coverTextColor).font("bold").fontSize(30);
    doc.text(book.title, frontX + 0.5 * IN, H * 0.25, { width: tw - IN, align: "center" });
    doc.font("body").fontSize(16).text(book.author, frontX + 0.5 * IN, H * 0.78, { width: tw - IN, align: "center" });
  }

  // --- Spine --------------------------------------------------------------
  // The spine cut from the author's full wrap already has its own lettering
  const spineArt = book.ownSpine;
  if (spineArt) {
    const img = await toPrintResolution(spineArt, spine / IN, H / IN);
    doc.image(Buffer.from(img), BLEED + tw, 0, { width: spine, height: H });
  } else if (opts.spineText !== false && pageCount >= MIN_PAGES_FOR_SPINE_TEXT) {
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
  if (back) {
    await panel(back, 0, BLEED + tw);
  } else {
    const pad = 0.6 * IN;
    const backX = BLEED + pad;
    const backW = tw - 2 * pad;
    doc.fillColor(s.coverTextColor).font("bold").fontSize(16);
    doc.text(book.title, backX, BLEED + 0.8 * IN, { width: backW, align: "center" });
    doc.moveDown(1).font("body").fontSize(11);
    doc.text(book.blurb, backX, doc.y, { width: backW, align: "justify", lineGap: 3, height: th * 0.55, ellipsis: true });
    doc.moveDown(1).font("italic").fontSize(11);
    doc.text(book.author, backX, doc.y, { width: backW, align: "center" });
  }

  // Barcode area — the printer puts the ISBN barcode here, so keep it white and empty (2" × 1.2").
  if (opts.barcode !== false) doc.rect(BLEED + tw - 0.25 * IN - 2 * IN, H - BLEED - 0.25 * IN - 1.2 * IN, 2 * IN, 1.2 * IN).fill("#ffffff");

  doc.end();
  return out;
}
