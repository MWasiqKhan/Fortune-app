import "server-only";
import sharp from "sharp";

/**
 * "One image" covers: the author's finished full wrap (back + spine + front side by side in one picture).
 * We find the two spine lines, cut the picture into its three parts and fit each part to the real print
 * sizes (trim size + bleed, and the spine width that comes from the page count).
 */

/** Where the spine is, as fractions of the image width (0 = left edge, 1 = right edge). */
export type SpineLines = { left: number; right: number; confident: boolean };

const SAMPLE_WIDTH = 900;

/**
 * Find the spine: the pair of vertical lines near the middle that run down (almost) the whole picture.
 * For every column we measure the colour jump to its neighbour on every row and keep the 25th percentile,
 * so only edges that are there from top to bottom count — trees, text and clouds don't. Without a clear
 * pair we fall back to the middle with the expected spine width.
 */
export async function detectSpine(data: Uint8Array, expectedSpineFraction: number): Promise<SpineLines> {
  const { data: px, info } = await sharp(Buffer.from(data)).removeAlpha().resize(SAMPLE_WIDTH).raw().toBuffer({ resolveWithObject: true });
  const W = info.width;
  const H = info.height;
  const y0 = Math.floor(H * 0.04);
  const y1 = Math.ceil(H * 0.96);
  const edge = new Float64Array(W);
  const diffs = new Float64Array(y1 - y0);
  for (let x = 1; x < W - 1; x++) {
    for (let y = y0; y < y1; y++) {
      const a = (y * W + x - 1) * 3;
      const b = (y * W + x + 1) * 3;
      diffs[y - y0] = Math.abs(px[a] - px[b]) + Math.abs(px[a + 1] - px[b + 1]) + Math.abs(px[a + 2] - px[b + 2]);
    }
    const sorted = Array.from(diffs).sort((p, q) => p - q);
    edge[x] = sorted[Math.floor(sorted.length * 0.25)];
  }
  // A line is often 2 px wide after resizing: use the stronger of each column and its neighbour
  const e = (x: number) => Math.max(edge[x] ?? 0, edge[x + 1] ?? 0);

  const fallback = (): SpineLines => {
    const half = Math.min(0.2, Math.max(0.004, expectedSpineFraction)) / 2;
    return { left: 0.5 - half, right: 0.5 + half, confident: false };
  };

  let best = { score: 0, l: 0, r: 0 };
  const lo = Math.floor(W * 0.25);
  const hi = Math.ceil(W * 0.75);
  const minGap = Math.max(3, Math.floor(W * 0.008));
  const maxGap = Math.ceil(W * 0.22);
  for (let l = lo; l < hi; l++) {
    if (e(l) < 12) continue;
    for (let r = l + minGap; r <= Math.min(hi, l + maxGap); r++) {
      if (e(r) < 12) continue;
      const centre = (l + r) / 2 / W;
      // Both lines must be strong; the weaker one decides. Prefer spines near the middle.
      const score = Math.min(e(l), e(r)) * (1 - 1.6 * Math.abs(centre - 0.5));
      if (score > best.score) best = { score, l, r };
    }
  }
  if (best.score < 15) return fallback();
  return { left: (best.l + 1) / W, right: (best.r + 1) / W, confident: true };
}

/** Median colour of a picture, and a readable text colour on it (the most different colour that's in it). */
async function spineColours(strip: Buffer) {
  const { data: px } = await sharp(strip).removeAlpha().resize(40, 200, { fit: "fill" }).raw().toBuffer({ resolveWithObject: true });
  const n = px.length / 3;
  const channel = (c: number) => {
    const v: number[] = [];
    for (let i = 0; i < n; i++) v.push(px[i * 3 + c]);
    v.sort((a, b) => a - b);
    return v[Math.floor(n / 2)];
  };
  const bg = [channel(0), channel(1), channel(2)];
  // Text colour = the 3% of pixels furthest from the background (the letters), if they stand out enough
  const dist = (p: number[]) => Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
  const pixels = Array.from({ length: n }, (_, i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]]).sort((a, b) => dist(b) - dist(a));
  const far = pixels.slice(0, Math.max(1, Math.floor(n * 0.03)));
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  let text = lum(bg) > 140 ? [17, 17, 17] : [255, 255, 255];
  if (dist(far[far.length - 1]) > 200) text = [0, 1, 2].map((c) => Math.round(far.reduce((s, p) => s + p[c], 0) / far.length));
  const hex = (c: number[]) => "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  return { background: hex(bg), text: hex(text) };
}

/**
 * Fit one cut-out part to its exact print size (300 DPI). A small difference in shape (up to 7%) is
 * absorbed by stretching, which nobody can see; a bigger one is cropped evenly so nothing is squashed.
 */
async function fitPart(part: Buffer, widthPx: number, heightPx: number) {
  const { width = 1, height = 1 } = await sharp(part).metadata();
  const shapeDiff = Math.abs(width / height / (widthPx / heightPx) - 1);
  const fit = shapeDiff <= 0.07 ? "fill" : "cover";
  const out = await sharp(part).resize(widthPx, heightPx, { fit, position: "centre", kernel: "lanczos3" }).withMetadata({ density: 300 }).jpeg({ quality: 94, chromaSubsampling: "4:4:4" }).toBuffer();
  return { data: new Uint8Array(out), shapeDiff, cropped: fit === "cover" };
}

export type WrapParts = {
  front: Uint8Array;
  back: Uint8Array;
  /** The spine cut-out, only when it fits the real spine without visibly squashing it. */
  spine?: Uint8Array;
  /** Spine colours taken from the picture (used when the spine is rebuilt from colour + text). */
  spineColor: string;
  spineTextColor: string;
  /** The front cut-out as uploaded, for the Kindle ebook cover. */
  ebookFront: Uint8Array;
  warnings: string[];
};

/**
 * Cut a full wrap into back / spine / front and size each part for print.
 * Panels are trim + 0.125" bleed on the outer, top and bottom edges (the PDF places them exactly).
 */
export async function splitWrap(data: Uint8Array, lines: { left: number; right: number }, size: { trimWidthIn: number; trimHeightIn: number; spineIn: number }): Promise<WrapParts> {
  const src = Buffer.from(data);
  const { width: W = 0, height: H = 0 } = await sharp(src).metadata();
  const l = Math.round(Math.min(lines.left, lines.right) * W);
  const r = Math.round(Math.max(lines.left, lines.right) * W);
  if (l < W * 0.15 || r > W * 0.85 || r - l < 1) throw new Error("The spine lines are not in a sensible place — move them onto the edges of the spine.");
  const cut = (x0: number, x1: number) => sharp(src).extract({ left: x0, top: 0, width: Math.max(1, x1 - x0), height: H }).toBuffer();
  const [backPart, spinePart, frontPart] = await Promise.all([cut(0, l), cut(l, r), cut(r, W)]);

  const bleed = 0.125;
  const panelW = Math.round((size.trimWidthIn + bleed) * 300);
  const panelH = Math.round((size.trimHeightIn + 2 * bleed) * 300);
  const [front, back] = await Promise.all([fitPart(frontPart, panelW, panelH), fitPart(backPart, panelW, panelH)]);

  const warnings: string[] = [];
  const needW = Math.round(size.trimWidthIn * 300);
  const needH = Math.round(size.trimHeightIn * 300);
  const frontPxW = W - r;
  if (frontPxW < needW * 0.9 || H < needH * 0.9) {
    warnings.push(`Your picture is ${W} × ${H} px, so the front is about ${frontPxW} × ${H} px. For a sharp paperback the front should be at least ${needW} × ${needH} px (300 DPI) — it has been enlarged and may look soft in print.`);
  }
  if (front.cropped || back.cropped) {
    warnings.push(`Your picture has a different shape from a ${size.trimWidthIn}" × ${size.trimHeightIn}" book, so a little was trimmed from the edges of the ${front.cropped && back.cropped ? "front and back" : front.cropped ? "front" : "back"}. Check that no text got too close to the edge.`);
  }

  // Spine: keep the real artwork if its shape is close to the real spine, else rebuild it from its colours
  const colours = await spineColours(spinePart);
  const spinePxW = r - l;
  const realRatio = size.spineIn / (size.trimHeightIn + 2 * bleed);
  const squash = realRatio / (spinePxW / H);
  let spine: Uint8Array | undefined;
  if (squash >= 0.8 && squash <= 1.25) {
    const s = await sharp(spinePart)
      .resize(Math.max(1, Math.round(size.spineIn * 300)), panelH, { fit: "fill", kernel: "lanczos3" })
      .withMetadata({ density: 300 })
      .jpeg({ quality: 94, chromaSubsampling: "4:4:4" })
      .toBuffer();
    spine = new Uint8Array(s);
  } else {
    warnings.push(
      `The spine in your picture is ${squash < 1 ? "wider" : "narrower"} than the real spine of a ${size.spineIn.toFixed(3)}" book (it depends on the page count), so it would look ${squash < 1 ? "squashed" : "stretched"}. We rebuilt the spine in its own colours with the title and author.`,
    );
  }

  return { front: front.data, back: back.data, spine, spineColor: colours.background, spineTextColor: colours.text, ebookFront: new Uint8Array(frontPart), warnings };
}
