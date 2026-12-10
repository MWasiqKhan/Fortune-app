import { AIError, httpError, readSSE, type StreamEnd, type TextProvider, type TextRequest } from "../types";
import { modelList } from "./openai-compatible";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

const key = () => process.env.GEMINI_API_KEY;
const models = () => modelList(process.env.GEMINI_MODEL, "gemini-3.5-flash,gemini-3.5-flash-lite,gemini-flash-lite-latest");
// How much the model "thinks" before writing. "minimal" is fastest. Empty = model default.
const thinking = () => (process.env.GEMINI_THINKING ?? "minimal").trim();
/**
 * The free tier sometimes queues requests for a long time. If no words arrive
 * within this time we give up, so the next provider (Groq) can answer instead.
 */
const firstTokenTimeoutMs = () => Number(process.env.AI_FIRST_TOKEN_TIMEOUT_MS) || 30_000;

function body(req: TextRequest, withThinking: boolean) {
  return JSON.stringify({
    ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
    contents: [{ role: "user", parts: [{ text: req.prompt }] }],
    generationConfig: {
      temperature: req.temperature ?? 0.8,
      maxOutputTokens: req.maxTokens ?? 8192,
      ...(req.json ? { responseMimeType: "application/json" } : {}),
      ...(req.json && req.schema ? { responseJsonSchema: req.schema } : {}),
      ...(withThinking && thinking() ? { thinkingConfig: { thinkingLevel: thinking() } } : {}),
    },
  });
}

type GeminiChunk = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

function textOf(chunk: GeminiChunk) {
  if (chunk.promptFeedback?.blockReason) {
    throw new AIError(`Gemini blocked the request (${chunk.promptFeedback.blockReason})`, "BAD_OUTPUT", "gemini");
  }
  return (chunk.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("");
}

async function callModel(model: string, path: string, req: TextRequest, signal: AbortSignal, withThinking = true): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${model}:${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key()! },
      body: body(req, withThinking),
      signal,
    });
  } catch (e) {
    throw new AIError(`Gemini network error: ${(e as Error).message}`, "UNAVAILABLE", "gemini");
  }
  if (!res.ok) {
    const err = await httpError(`gemini:${model}`, res);
    // Some models don't support the chosen thinking level — retry once with the model's default.
    if (withThinking && res.status === 400 && /thinking/i.test(err.message)) return callModel(model, path, req, signal, false);
    throw err;
  }
  return res;
}

/** Each Gemini model has its own free daily quota, so try the next model when one is used up or busy. */
async function call(path: string, req: TextRequest, signal: AbortSignal): Promise<Response> {
  if (!key()) throw new AIError("GEMINI_API_KEY is not set", "NOT_CONFIGURED", "gemini");
  let lastError: unknown;
  for (const model of models()) {
    try {
      return await callModel(model, path, req, signal);
    } catch (e) {
      lastError = e;
      if (signal.aborted || !(e instanceof AIError && (e.code === "RATE_LIMIT" || e.code === "UNAVAILABLE"))) throw e;
      console.warn(`[ai] gemini:${model} busy, trying next model`);
    }
  }
  throw lastError;
}

async function* streamGemini(req: TextRequest): AsyncGenerator<string, StreamEnd> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), firstTokenTimeoutMs());
  try {
    const res = await call("streamGenerateContent?alt=sse", req, ctrl.signal);
    let finishReason = "";
    for await (const data of readSSE(res)) {
      const chunk = JSON.parse(data) as GeminiChunk;
      finishReason = chunk.candidates?.[0]?.finishReason || finishReason;
      const text = textOf(chunk);
      if (text) {
        clearTimeout(timer);
        yield text;
      }
    }
    return { truncated: finishReason === "MAX_TOKENS" };
  } catch (e) {
    if (ctrl.signal.aborted) {
      throw new AIError(`Gemini did not start answering within ${firstTokenTimeoutMs()}ms`, "UNAVAILABLE", "gemini");
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const gemini: TextProvider = {
  id: "gemini",
  isConfigured: () => Boolean(key()),

  // Uses streaming internally too, so the "too slow to start" timeout also protects normal requests.
  async generate(req) {
    const gen = streamGemini(req);
    let text = "";
    while (true) {
      const r = await gen.next();
      if (r.done) return { text, truncated: r.value.truncated };
      text += r.value;
    }
  },

  stream: streamGemini,
};
