import { AIError, httpError, readSSE, type TextProvider, type TextRequest } from "../types";

/** "a, b ,c" → ["a","b","c"] */
export const modelList = (value: string | undefined, fallback: string) =>
  (value || fallback)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);

/**
 * Any provider that speaks the OpenAI "chat completions" format:
 * Groq, OpenAI, OpenRouter, Together, Cloudflare Workers AI (OpenAI endpoint)…
 *
 * `models` can list several models. Each model has its own free limits, so if
 * one is rate-limited or busy we try the next one before giving up.
 */
export function openAICompatible(opts: {
  id: string;
  baseUrl: () => string;
  apiKey: () => string | undefined;
  models: () => string[];
}): TextProvider {
  function body(req: TextRequest, model: string, stream: boolean) {
    return JSON.stringify({
      model,
      messages: [...(req.system ? [{ role: "system", content: req.system }] : []), { role: "user", content: req.prompt }],
      temperature: req.temperature ?? 0.8,
      max_tokens: req.maxTokens ?? 8192,
      stream,
      ...(req.json
        ? {
            response_format: req.schema
              ? { type: "json_schema", json_schema: { name: "output", schema: req.schema } }
              : { type: "json_object" },
          }
        : {}),
    });
  }

  async function call(req: TextRequest, stream: boolean) {
    const apiKey = opts.apiKey();
    if (!apiKey) throw new AIError(`${opts.id} API key is not set`, "NOT_CONFIGURED", opts.id);
    let lastError: AIError | undefined;
    for (const model of opts.models()) {
      let res: Response;
      try {
        res = await fetch(`${opts.baseUrl()}/chat/completions`, {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
          body: body(req, model, stream),
        });
      } catch (e) {
        lastError = new AIError(`${opts.id} network error: ${(e as Error).message}`, "UNAVAILABLE", opts.id);
        continue;
      }
      if (res.ok) return res;
      lastError = await httpError(`${opts.id}:${model}`, res);
      if (lastError.code !== "RATE_LIMIT" && lastError.code !== "UNAVAILABLE") throw lastError;
      console.warn(`[ai] ${opts.id}:${model} busy, trying next model`);
    }
    throw lastError ?? new AIError(`${opts.id} has no models configured`, "NOT_CONFIGURED", opts.id);
  }

  return {
    id: opts.id,
    isConfigured: () => Boolean(opts.apiKey()),

    async generate(req) {
      const res = await call(req, false);
      const json = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
      const choice = json.choices?.[0];
      return { text: choice?.message?.content ?? "", truncated: choice?.finish_reason === "length" };
    },

    async *stream(req) {
      const res = await call(req, true);
      let finishReason = "";
      for await (const data of readSSE(res)) {
        if (data === "[DONE]") break;
        const chunk = JSON.parse(data) as { choices?: { delta?: { content?: string }; finish_reason?: string | null }[] };
        finishReason = chunk.choices?.[0]?.finish_reason || finishReason;
        const text = chunk.choices?.[0]?.delta?.content;
        if (text) yield text;
      }
      return { truncated: finishReason === "length" };
    },
  };
}

export const groq = openAICompatible({
  id: "groq",
  baseUrl: () => "https://api.groq.com/openai/v1",
  apiKey: () => process.env.GROQ_API_KEY,
  models: () => modelList(process.env.GROQ_MODEL, "openai/gpt-oss-120b,openai/gpt-oss-20b"),
});

export const openai = openAICompatible({
  id: "openai",
  baseUrl: () => process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
  apiKey: () => process.env.OPENAI_API_KEY,
  models: () => modelList(process.env.OPENAI_MODEL, "gpt-4o-mini"),
});
