import "server-only";
import sharp from "sharp";
import { AIError, httpError, type ImageProvider, type ImageRequest } from "./types";

/**
 * Image generation (covers, illustrations).
 *
 * Which provider: IMAGE_PROVIDERS (comma list, tried in order) or IMAGE_PROVIDER (one).
 * Default: "openai" when OPENAI_API_KEY is set, otherwise "cloudflare" (free, daily allowance).
 * Model / quality / size come from env too (see .env.example) — never hardcoded here.
 */

const openaiBase = () => process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
const openaiModel = () => process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
/** "final" images use high quality, drafts / previews medium. */
const openaiQuality = (q: ImageRequest["quality"]) =>
  q === "draft" ? process.env.OPENAI_IMAGE_DRAFT_QUALITY || "medium" : process.env.OPENAI_IMAGE_QUALITY || "high";
/** Largest portrait size the model supports (we resize to the exact target afterwards). */
const openaiSize = (o: ImageRequest["orientation"]) =>
  o === "portrait" ? process.env.OPENAI_IMAGE_SIZE_PORTRAIT || "1024x1536" : o === "landscape" ? process.env.OPENAI_IMAGE_SIZE_LANDSCAPE || "1536x1024" : "1024x1024";
const openaiTimeoutMs = () => Number(process.env.OPENAI_IMAGE_TIMEOUT_MS) || 150_000;
const LOWER: Record<string, string> = { high: "medium", medium: "low", auto: "medium" };

/** Add an admin hint to OpenAI errors that need action on platform.openai.com. */
function openaiHint(err: AIError) {
  if (err.code === "QUOTA") err.message = `OpenAI API has no credits (platform.openai.com → Settings → Billing). ${err.message}`;
  else if (/verif/i.test(err.message))
    err.message = `OpenAI organization must be verified to use ${openaiModel()} (https://platform.openai.com/settings/organization/general → Verify). ${err.message}`;
  return err;
}

async function openaiCall(req: ImageRequest, quality: string): Promise<{ data: Uint8Array; mime: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), openaiTimeoutMs());
  const refs = req.references ?? [];
  let res: Response;
  try {
    if (refs.length) {
      // Reference images (e.g. character sheets) → the edits endpoint, so the same character looks the same
      const form = new FormData();
      form.set("model", openaiModel());
      form.set("prompt", req.prompt);
      form.set("size", openaiSize(req.orientation));
      form.set("quality", quality);
      form.set("n", "1");
      refs.slice(0, 8).forEach((r, i) => form.append("image[]", new Blob([Buffer.from(r.data)], { type: r.mime }), `ref-${i}.${r.mime.split("/")[1] ?? "png"}`));
      res = await fetch(`${openaiBase()}/images/edits`, {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: form,
        signal: ctrl.signal,
      });
    } else {
      res = await fetch(`${openaiBase()}/images/generations`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({ model: openaiModel(), prompt: req.prompt, size: openaiSize(req.orientation), quality, n: 1 }),
        signal: ctrl.signal,
      });
    }
  } catch (e) {
    if (ctrl.signal.aborted) throw new AIError(`openai image timed out after ${openaiTimeoutMs() / 1000}s (quality ${quality})`, "UNAVAILABLE", "openai");
    throw new AIError(`openai image network error: ${(e as Error).message}`, "UNAVAILABLE", "openai");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw openaiHint(await httpError("openai-image", res));
  const json = (await res.json()) as { data?: { b64_json?: string }[] };
  const b64 = json.data?.[0]?.b64_json;
  if (!b64) throw new AIError("OpenAI returned no image", "BAD_OUTPUT", "openai");
  return { data: new Uint8Array(Buffer.from(b64, "base64")), mime: "image/png" };
}

/** OpenAI GPT Image models. Paid: needs credit on the OpenAI API account. */
const openaiImage: ImageProvider = {
  id: "openai",
  free: false,
  isConfigured: () => Boolean(process.env.OPENAI_API_KEY),
  async generate(req) {
    const quality = openaiQuality(req.quality);
    try {
      return await openaiCall(req, quality);
    } catch (e) {
      // Slow generation: retry ONCE with a lower quality before giving up (the job then refunds)
      if (e instanceof AIError && /timed out/.test(e.message) && LOWER[quality]) {
        console.warn(`[ai] ${e.message} — retrying once with quality ${LOWER[quality]}`);
        return openaiCall(req, LOWER[quality]);
      }
      throw e;
    }
  },
};

/**
 * Cloudflare Workers AI — has a FREE daily allowance.
 * Needs CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN (see .env.example).
 */
// Lucid Origin writes titles cleanly and follows prompts well (tested Dec 2026); the others are backups.
const CF_DEFAULT_MODELS = "@cf/leonardo/lucid-origin,@cf/leonardo/phoenix-1.0,@cf/black-forest-labs/flux-1-schnell";

function cfInput(model: string, req: ImageRequest) {
  // flux-1-schnell only takes a prompt + steps (square images). Newer models accept a size.
  if (model.includes("flux-1-schnell")) return { prompt: req.prompt, steps: 8 };
  // Portrait 1280×2048 = exactly the 1:1.6 shape Amazon KDP recommends for ebook covers
  const [width, height] = req.orientation === "portrait" ? [1280, 2048] : req.orientation === "landscape" ? [2048, 1280] : [1536, 1536];
  return { prompt: req.prompt, width, height, seed: Math.floor(Math.random() * 1_000_000) };
}

/** Workers AI answers either with JSON `{ result: { image: base64 } }` or with the image bytes directly. */
async function cfImage(res: Response): Promise<{ data: Uint8Array; mime: string } | null> {
  const type = res.headers.get("content-type") ?? "";
  if (type.startsWith("image/")) return { data: new Uint8Array(await res.arrayBuffer()), mime: type.split(";")[0] };
  const json = (await res.json()) as { result?: { image?: string } };
  if (!json.result?.image) return null;
  const data = new Uint8Array(Buffer.from(json.result.image, "base64"));
  const mime = data[0] === 0x89 ? "image/png" : "image/jpeg";
  return { data, mime };
}

const cloudflareImage: ImageProvider = {
  id: "cloudflare",
  free: true,
  isConfigured: () => Boolean(process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN),
  async generate(req) {
    const models = (process.env.CLOUDFLARE_IMAGE_MODEL || CF_DEFAULT_MODELS).split(",").map((m) => m.trim()).filter(Boolean);
    let lastError: AIError | undefined;
    for (const model of models) {
      let res: Response;
      try {
        res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
          body: JSON.stringify(cfInput(model, req)),
        });
      } catch (e) {
        lastError = new AIError(`cloudflare image network error: ${(e as Error).message}`, "UNAVAILABLE", "cloudflare");
        continue;
      }
      if (!res.ok) {
        lastError = await httpError(`cloudflare:${model}`, res);
        // Unknown model / bad input for this model / busy → try the next model
        if (lastError.canFallback || res.status === 400) {
          console.warn(`[ai] cloudflare:${model} failed (${res.status}), trying next model`);
          continue;
        }
        throw lastError;
      }
      const img = await cfImage(res);
      if (img) return img;
      lastError = new AIError(`Cloudflare ${model} returned no image`, "BAD_OUTPUT", "cloudflare");
    }
    throw lastError ?? new AIError("No Cloudflare image model configured", "NOT_CONFIGURED", "cloudflare");
  },
};

const IMAGE_PROVIDERS: Record<string, ImageProvider> = { openai: openaiImage, cloudflare: cloudflareImage };

/** Provider order from env; default = the paid OpenAI provider when its key is set. */
export function imageProviderOrder() {
  const raw = process.env.IMAGE_PROVIDERS || process.env.IMAGE_PROVIDER || (process.env.OPENAI_API_KEY ? "openai" : "cloudflare");
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * All image providers failed. `allFree` = only free providers were tried (so a 429 really is the
 * free daily allowance). `primary` = the error of the first (preferred) provider — usually the real cause.
 */
export class ImageGenerationError extends AIError {
  constructor(
    public errors: AIError[],
    public allFree: boolean,
  ) {
    const primary = errors[0];
    super(errors.map((e) => `[${e.provider ?? "?"} ${e.code}] ${e.message}`).join(" | ").slice(0, 3000), primary?.code ?? "PROVIDER", primary?.provider);
  }
  get primary() {
    return this.errors[0];
  }
}

/**
 * Generate an image, trying providers in order, then resize it to EXACTLY `target` px
 * (e.g. 1600×2560 for Kindle covers) with a clean Lanczos resize + centre crop.
 * The result is a high-quality JPEG (small enough for storage and uploads).
 */
export async function generateImage(
  req: ImageRequest & { target?: { width: number; height: number } },
): Promise<{ data: Uint8Array; mime: string; provider: string; width: number; height: number }> {
  const list = imageProviderOrder()
    .map((id) => IMAGE_PROVIDERS[id])
    .filter((p) => p?.isConfigured());
  if (list.length === 0) throw new AIError("No image provider is configured (IMAGE_PROVIDERS / OPENAI_API_KEY / CLOUDFLARE_*)", "NOT_CONFIGURED");
  const errors: AIError[] = [];
  for (const p of list) {
    // Reference images only work with providers that support them
    if (req.references?.length && p.id !== "openai") continue;
    try {
      const img = await p.generate(req);
      return { ...(await toTarget(img.data, req.target)), provider: p.id };
    } catch (e) {
      const err = e instanceof AIError ? e : new AIError((e as Error).message, "PROVIDER", p.id);
      if (!err.provider) err.provider = p.id;
      errors.push(err);
      console.warn(`[ai] image ${p.id} failed:`, err.message.slice(0, 300));
      if (!err.canFallback) break;
    }
  }
  if (errors.length === 0) throw new AIError("No image provider can use reference images (set IMAGE_PROVIDERS to include openai)", "NOT_CONFIGURED");
  throw new ImageGenerationError(errors, errors.every((e) => IMAGE_PROVIDERS[e.provider ?? ""]?.free));
}

/** Resize to the exact target size (cover-fit, centre crop). Without a target: just re-encode. */
async function toTarget(data: Uint8Array, target?: { width: number; height: number }) {
  const img = sharp(Buffer.from(data));
  const out = target ? img.resize(target.width, target.height, { fit: "cover", position: "centre", kernel: "lanczos3" }) : img;
  const { data: buf, info } = await out.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(buf), mime: "image/jpeg", width: info.width, height: info.height };
}

/**
 * Print version of an image: upscaled so it has 300 pixels per inch at the given printed size,
 * with the DPI written into the file. Used for print covers and illustrations.
 */
export async function toPrintResolution(data: Uint8Array, widthIn: number, heightIn: number, format: "png" | "jpeg" = "jpeg") {
  const width = Math.round(widthIn * 300);
  const height = Math.round(heightIn * 300);
  const img = sharp(Buffer.from(data)).resize(width, height, { fit: "cover", position: "centre", kernel: "lanczos3" }).withMetadata({ density: 300 });
  const buf = format === "png" ? await img.png().toBuffer() : await img.jpeg({ quality: 94, chromaSubsampling: "4:4:4" }).toBuffer();
  return new Uint8Array(buf);
}

export type ImageProbe = {
  provider: string;
  configured: boolean;
  model: string;
  endpoint: string;
  status: number | null;
  ok: boolean;
  seconds: number;
  /** Raw provider answer (admin only). Keys are never included. */
  raw: string;
};

/**
 * ADMIN DIAGNOSTIC: one small real image request per provider in IMAGE_PROVIDERS order, with the
 * current settings, returning the raw HTTP status + body. Shows the real reason when covers fail.
 * Costs about one low-quality image on paid providers.
 */
export async function probeImageProviders(): Promise<{ order: string[]; probes: ImageProbe[] }> {
  const order = imageProviderOrder();
  const probes: ImageProbe[] = [];
  const prompt = "A small red apple on a plain white table, simple illustration. No text.";
  for (const id of order) {
    const started = Date.now();
    const done = (p: Omit<ImageProbe, "seconds">) => probes.push({ ...p, seconds: Math.round((Date.now() - started) / 100) / 10 });
    if (id === "openai") {
      const model = openaiModel();
      const endpoint = `${openaiBase()}/images/generations`;
      if (!process.env.OPENAI_API_KEY) {
        done({ provider: id, configured: false, model, endpoint, status: null, ok: false, raw: "OPENAI_API_KEY is not set in this environment." });
        continue;
      }
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({ model, prompt, size: "1024x1024", quality: "low", n: 1 }),
        });
        const text = await res.text();
        done({ provider: id, configured: true, model, endpoint, status: res.status, ok: res.ok, raw: res.ok ? `OK — image received (${text.length.toLocaleString()} bytes of JSON)` : text.slice(0, 3000) });
      } catch (e) {
        done({ provider: id, configured: true, model, endpoint, status: null, ok: false, raw: `Network error: ${(e as Error).message}` });
      }
    } else if (id === "cloudflare") {
      const model = (process.env.CLOUDFLARE_IMAGE_MODEL || CF_DEFAULT_MODELS).split(",")[0].trim();
      const endpoint = `https://api.cloudflare.com/client/v4/accounts/<account>/ai/run/${model}`;
      if (!process.env.CLOUDFLARE_ACCOUNT_ID || !process.env.CLOUDFLARE_API_TOKEN) {
        done({ provider: id, configured: false, model, endpoint, status: null, ok: false, raw: "CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is not set." });
        continue;
      }
      try {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
          body: JSON.stringify(cfInput(model, { prompt, orientation: "square" })),
        });
        const type = res.headers.get("content-type") ?? "";
        const raw = type.startsWith("image/") ? `OK — ${type} image received` : (await res.text()).slice(0, 3000);
        done({ provider: id, configured: true, model, endpoint, status: res.status, ok: res.ok, raw: res.ok && !type.startsWith("image/") ? `OK — ${raw.slice(0, 200)}…` : raw });
      } catch (e) {
        done({ provider: id, configured: true, model, endpoint, status: null, ok: false, raw: `Network error: ${(e as Error).message}` });
      }
    } else {
      done({ provider: id, configured: false, model: "", endpoint: "", status: null, ok: false, raw: `Unknown provider "${id}" in IMAGE_PROVIDERS.` });
    }
  }
  return { order, probes };
}
