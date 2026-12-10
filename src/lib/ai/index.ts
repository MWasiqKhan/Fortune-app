import "server-only";
import { gemini } from "./providers/gemini";
import { groq, openai } from "./providers/openai-compatible";
import { AIError, type StreamEnd, type TextOutput, type TextProvider, type TextRequest } from "./types";

export { AIError } from "./types";
export { generateImage } from "./image";
export { synthesizeSpeech } from "./speech";
export type { StreamEnd, TextRequest } from "./types";

/**
 * All text providers we know about. To add one later (e.g. Anthropic Claude):
 *   1. create providers/anthropic.ts that implements TextProvider
 *   2. add it to this map
 *   3. put "anthropic" in AI_TEXT_PROVIDERS in your .env
 */
const TEXT_PROVIDERS: Record<string, TextProvider> = { gemini, groq, openai };

/** Provider order from env, e.g. AI_TEXT_PROVIDERS="groq,gemini" → try Groq, fall back to Gemini. */
function chain(): TextProvider[] {
  const ids = (process.env.AI_TEXT_PROVIDERS || "groq,gemini")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const list = ids.map((id) => TEXT_PROVIDERS[id]).filter((p): p is TextProvider => Boolean(p));
  const configured = list.filter((p) => p.isConfigured());
  if (configured.length === 0) {
    throw new AIError("No AI provider is configured. Add GEMINI_API_KEY or GROQ_API_KEY to .env", "NOT_CONFIGURED");
  }
  return configured;
}

export type TextResult = { text: string; provider: string; truncated: boolean };

/**
 * Try each provider in order. Move to the next one on rate limits, outages,
 * missing keys or unusable answers (`check` can reject an answer with BAD_OUTPUT).
 */
async function withFallback<T>(req: TextRequest, check: (out: TextOutput, provider: string) => T): Promise<{ value: T; provider: string }> {
  let lastError: unknown;
  for (const provider of chain()) {
    try {
      const out = await provider.generate(req);
      if (!out.text.trim()) throw new AIError(`${provider.id} returned an empty answer`, "UNAVAILABLE", provider.id);
      return { value: check(out, provider.id), provider: provider.id };
    } catch (e) {
      lastError = e;
      console.warn(`[ai] ${provider.id} failed:`, (e as Error).message);
      if (!(e instanceof AIError && e.canFallback)) throw e;
    }
  }
  throw lastError;
}

/**
 * Generate text, falling back to the next provider on rate limits / outages.
 * Check `truncated`: true means the answer was cut off by the token limit.
 */
export async function generateText(req: TextRequest): Promise<TextResult> {
  const { value, provider } = await withFallback(req, (out) => out);
  return { ...value, provider };
}

/** Strip ```json fences / extra words and parse the JSON object. */
function parseJSON<T>(text: string, provider: string): T {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return JSON.parse(cleaned.slice(cleaned.indexOf("{"), cleaned.lastIndexOf("}") + 1)) as T;
  } catch {
    throw new AIError(`${provider} returned invalid JSON`, "BAD_OUTPUT", provider);
  }
}

/** Generate and parse a JSON object. Pass `schema` to make providers that support it follow the exact shape. */
export async function generateJSON<T>(req: TextRequest): Promise<{ data: T; provider: string }> {
  const { value, provider } = await withFallback({ ...req, json: true, temperature: req.temperature ?? 0.7 }, (out, p) => {
    // A cut-off JSON answer may still parse (e.g. a shorter list), so never accept it.
    if (out.truncated) throw new AIError(`${p} answer was cut off (max tokens)`, "BAD_OUTPUT", p);
    return parseJSON<T>(out.text, p);
  });
  return { data: value, provider };
}

/**
 * Stream text. Falls back to the next provider only if a provider fails BEFORE
 * sending its first words (after that we can't switch without duplicating text).
 * When the stream ends, its return value tells whether it was cut off (`{ truncated }`).
 */
export async function streamText(req: TextRequest): Promise<{ provider: string; stream: AsyncGenerator<string, StreamEnd> }> {
  let lastError: unknown;
  for (const provider of chain()) {
    const gen = provider.stream(req);
    try {
      const first = await gen.next();
      if (first.done) throw new AIError(`${provider.id} returned an empty answer`, "UNAVAILABLE", provider.id);
      async function* rest(): AsyncGenerator<string, StreamEnd> {
        yield first.value as string;
        return yield* gen;
      }
      return { provider: provider.id, stream: rest() };
    } catch (e) {
      lastError = e;
      console.warn(`[ai] ${provider.id} stream failed:`, (e as Error).message);
      if (!(e instanceof AIError && e.canFallback)) throw e;
    }
  }
  throw lastError;
}
