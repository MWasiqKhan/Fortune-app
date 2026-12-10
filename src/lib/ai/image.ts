import "server-only";
import { AIError, httpError, type ImageProvider, type ImageRequest } from "./types";

/** OpenAI image models (gpt-image-*). Paid: needs credit on the OpenAI API account. */
const openaiImage: ImageProvider = {
  id: "openai",
  isConfigured: () => Boolean(process.env.OPENAI_API_KEY),
  async generate(req) {
    const size = req.orientation === "portrait" ? "1024x1536" : req.orientation === "landscape" ? "1536x1024" : "1024x1024";
    let res: Response;
    try {
      res = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/images/generations`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2",
          prompt: req.prompt,
          size,
          quality: process.env.OPENAI_IMAGE_QUALITY || "medium",
          n: 1,
        }),
      });
    } catch (e) {
      throw new AIError(`openai image network error: ${(e as Error).message}`, "UNAVAILABLE", "openai");
    }
    if (!res.ok) throw await httpError("openai-image", res);
    const json = (await res.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new AIError("OpenAI returned no image", "BAD_OUTPUT", "openai");
    return { data: new Uint8Array(Buffer.from(b64, "base64")), mime: "image/png" };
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

/** Generate an image, trying providers in IMAGE_PROVIDERS order (default "openai,cloudflare"). */
export async function generateImage(req: ImageRequest): Promise<{ data: Uint8Array; mime: string; provider: string }> {
  const ids = (process.env.IMAGE_PROVIDERS || "openai,cloudflare").split(",").map((s) => s.trim().toLowerCase());
  const list = ids.map((id) => IMAGE_PROVIDERS[id]).filter((p) => p?.isConfigured());
  if (list.length === 0) throw new AIError("No image provider is configured", "NOT_CONFIGURED");
  let lastError: unknown;
  for (const p of list) {
    try {
      return { ...(await p.generate(req)), provider: p.id };
    } catch (e) {
      lastError = e;
      console.warn(`[ai] image ${p.id} failed:`, (e as Error).message.slice(0, 200));
      if (!(e instanceof AIError && e.canFallback)) throw e;
    }
  }
  throw lastError;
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
  const order = (process.env.IMAGE_PROVIDERS || "openai,cloudflare").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const probes: ImageProbe[] = [];
  const prompt = "A small red apple on a plain white table, simple illustration. No text.";
  for (const id of order) {
    const started = Date.now();
    const done = (p: Omit<ImageProbe, "seconds">) => probes.push({ ...p, seconds: Math.round((Date.now() - started) / 100) / 10 });
    if (id === "openai") {
      const model = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2";
      const endpoint = `${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/images/generations`;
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
