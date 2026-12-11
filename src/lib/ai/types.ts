export type TextRequest = {
  system?: string;
  prompt: string;
  /** Ask the model to answer with a JSON object only. */
  json?: boolean;
  /** Optional JSON Schema the answer must follow (used by providers that support it, e.g. Gemini). */
  schema?: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
};

/** `truncated` = the model stopped because it hit the max output tokens, not because it was finished. */
export type TextOutput = { text: string; truncated: boolean };
/** What a stream returns when it ends (read it from the generator's final `{ done: true, value }`). */
export type StreamEnd = { truncated: boolean };

/** Every text AI provider (Gemini, Groq, OpenAI, Claude…) implements this. */
export interface TextProvider {
  id: string;
  isConfigured(): boolean;
  generate(req: TextRequest): Promise<TextOutput>;
  stream(req: TextRequest): AsyncGenerator<string, StreamEnd>;
}

// Images (book covers, later illustrations) — e.g. OpenAI, Cloudflare Workers AI
export type ImageRequest = {
  prompt: string;
  orientation: "portrait" | "square" | "landscape";
  /** "final" = high quality (default), "draft" = medium quality, faster and cheaper */
  quality?: "draft" | "final";
  /** Reference images (e.g. character sheets) so the same character looks the same */
  references?: { data: Uint8Array; mime: string }[];
};
export interface ImageProvider {
  id: string;
  /** true = free provider with a daily allowance (its 429 means "free limit reached") */
  free: boolean;
  isConfigured(): boolean;
  generate(req: ImageRequest): Promise<{ data: Uint8Array; mime: string }>;
}

// Speech (audiobooks) — e.g. Gemini TTS, OpenAI TTS, later ElevenLabs
export type SpeechRequest = { text: string; voiceId: string; style?: string };
export interface SpeechProvider {
  id: string;
  isConfigured(): boolean;
  /** Longest text (characters) one request may contain. */
  maxChars: number;
  /** Returns raw 16-bit mono PCM samples, so pieces from different providers can be joined. */
  synthesize(req: SpeechRequest): Promise<{ samples: Int16Array; sampleRate: number }>;
}

export type AIErrorCode = "RATE_LIMIT" | "UNAVAILABLE" | "NOT_CONFIGURED" | "BAD_OUTPUT" | "QUOTA" | "PROVIDER";

export class AIError extends Error {
  constructor(
    message: string,
    public code: AIErrorCode,
    public provider?: string,
  ) {
    super(message);
  }
  /** Should we try the next provider? */
  get canFallback() {
    return this.code === "RATE_LIMIT" || this.code === "UNAVAILABLE" || this.code === "NOT_CONFIGURED" || this.code === "BAD_OUTPUT" || this.code === "QUOTA";
  }
}

/** Map an HTTP error from any provider to an AIError. */
export async function httpError(provider: string, res: Response): Promise<AIError> {
  const body = (await res.text().catch(() => "")).slice(0, 500);
  // The paid account behind this key has no money left (e.g. OpenAI "insufficient_quota").
  if (/insufficient_quota|credit_balance_exhausted|billing_hard_limit/i.test(body)) {
    return new AIError(`${provider} account has no credit left: ${body}`, "QUOTA", provider);
  }
  // 413 = request bigger than the free per-minute limit; treat like a rate limit so another model/provider is tried.
  if (res.status === 429 || res.status === 413) return new AIError(`${provider} rate limit: ${body}`, "RATE_LIMIT", provider);
  // 404 = model retired / not available for this key → try the next model/provider.
  if (res.status === 404) return new AIError(`${provider} model not available: ${body}`, "UNAVAILABLE", provider);
  if (res.status >= 500) return new AIError(`${provider} unavailable (${res.status}): ${body}`, "UNAVAILABLE", provider);
  if (res.status === 401 || res.status === 403 || /API_KEY_INVALID|api key not valid|invalid api key/i.test(body))
    return new AIError(`${provider} rejected the API key (${res.status}): ${body}`, "NOT_CONFIGURED", provider);
  return new AIError(`${provider} error ${res.status}: ${body}`, "PROVIDER", provider);
}

/** Read a Server-Sent-Events body and yield each `data:` payload. */
export async function* readSSE(res: Response): AsyncGenerator<string> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, idx).trim();
      buffer = buffer.slice(idx + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
  const rest = buffer.trim();
  if (rest.startsWith("data:")) yield rest.slice(5).trim();
}
