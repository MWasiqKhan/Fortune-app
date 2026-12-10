import "server-only";
import { NARRATOR_VOICES } from "../config";
import { concatBytes, parseWav, pcmToMp3, silence, splitForSpeech } from "../audio";
import { modelList } from "./providers/openai-compatible";
import { AIError, httpError, type SpeechProvider, type SpeechRequest } from "./types";

const voice = (id: string) => NARRATOR_VOICES.find((v) => v.id === id) ?? NARRATOR_VOICES[0];

const DEFAULT_STYLE = "Read this like a professional audiobook narrator: warm, clear, natural pacing, expressive but not over-acted.";

/** Gemini TTS — works on the FREE Gemini key (limited requests per day). Several models = several quotas. */
const geminiSpeech: SpeechProvider = {
  id: "gemini",
  maxChars: 3000,
  isConfigured: () => Boolean(process.env.GEMINI_API_KEY),
  async synthesize(req) {
    const models = modelList(process.env.GEMINI_TTS_MODEL, "gemini-3.8-flash-tts,gemini-3.8-flash-lite-tts,gemini-3.1-flash-tts-preview");
    let lastError: AIError | undefined;
    for (const model of models) {
      let res: Response;
      try {
        res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
          body: JSON.stringify({
            // Only the words to be read. Gemini TTS has no separate instructions field (systemInstruction is
            // rejected), and any direction put in the prompt gets spoken aloud at the start of the audio.
            contents: [{ role: "user", parts: [{ text: req.text }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice(req.voiceId).gemini } } },
            },
          }),
        });
      } catch (e) {
        lastError = new AIError(`gemini tts network error: ${(e as Error).message}`, "UNAVAILABLE", "gemini");
        continue;
      }
      if (!res.ok) {
        lastError = await httpError(`gemini-tts:${model}`, res);
        if (lastError.canFallback) continue;
        throw lastError;
      }
      const json = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[] };
      const audio = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
      if (!audio) {
        lastError = new AIError("Gemini returned no audio", "BAD_OUTPUT", "gemini");
        continue;
      }
      const bytes = new Uint8Array(Buffer.from(audio.data, "base64"));
      if (audio.mimeType.includes("wav")) return parseWav(bytes);
      // Raw PCM, e.g. "audio/L16;codec=pcm;rate=24000"
      const rate = Number(/rate=(\d+)/.exec(audio.mimeType)?.[1] ?? 24000);
      return { samples: new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength - (bytes.byteLength % 2))), sampleRate: rate };
    }
    throw lastError ?? new AIError("No Gemini TTS model configured", "NOT_CONFIGURED", "gemini");
  },
};

/** OpenAI TTS — paid, needs credit on the OpenAI API account. */
const openaiSpeech: SpeechProvider = {
  id: "openai",
  maxChars: 3800,
  isConfigured: () => Boolean(process.env.OPENAI_API_KEY),
  async synthesize(req) {
    let res: Response;
    try {
      res = await fetch(`${process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"}/audio/speech`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
        body: JSON.stringify({
          model: process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
          voice: voice(req.voiceId).openai,
          input: req.text,
          instructions: req.style || DEFAULT_STYLE,
          response_format: "pcm", // 24 kHz, 16-bit, mono
        }),
      });
    } catch (e) {
      throw new AIError(`openai tts network error: ${(e as Error).message}`, "UNAVAILABLE", "openai");
    }
    if (!res.ok) throw await httpError("openai-tts", res);
    const buf = new Uint8Array(await res.arrayBuffer());
    return { samples: new Int16Array(buf.buffer.slice(0, buf.byteLength - (buf.byteLength % 2))), sampleRate: 24000 };
  },
};

const SPEECH_PROVIDERS: Record<string, SpeechProvider> = { gemini: geminiSpeech, openai: openaiSpeech };

function speechChain() {
  const ids = (process.env.SPEECH_PROVIDERS || "gemini,openai").split(",").map((s) => s.trim().toLowerCase());
  const list = ids.map((id) => SPEECH_PROVIDERS[id]).filter((p) => p?.isConfigured());
  if (list.length === 0) throw new AIError("No speech provider is configured", "NOT_CONFIGURED");
  return list;
}

async function speakPiece(req: SpeechRequest) {
  let lastError: unknown;
  for (const p of speechChain()) {
    if (req.text.length > p.maxChars) continue;
    try {
      return { ...(await p.synthesize(req)), provider: p.id };
    } catch (e) {
      lastError = e;
      console.warn(`[ai] speech ${p.id} failed:`, (e as Error).message.slice(0, 200));
      if (!(e instanceof AIError && e.canFallback)) throw e;
    }
  }
  throw lastError ?? new AIError("Text piece too long for every speech provider", "BAD_OUTPUT");
}

/**
 * Turn any length of text into one MP3. The text is split into pieces each provider can handle,
 * a few pieces are voiced at the same time, then everything is joined and encoded once.
 */
export async function synthesizeSpeech(opts: { text: string; voiceId: string; style?: string; concurrency?: number }) {
  const maxChars = Math.min(...speechChain().map((p) => p.maxChars));
  const pieces = splitForSpeech(opts.text, maxChars);
  if (pieces.length === 0) throw new AIError("Nothing to read", "BAD_OUTPUT");

  const results: Awaited<ReturnType<typeof speakPiece>>[] = new Array(pieces.length);
  let next = 0;
  const worker = async () => {
    while (next < pieces.length) {
      const i = next++;
      results[i] = await speakPiece({ text: pieces[i], voiceId: opts.voiceId, style: opts.style });
    }
  };
  await Promise.all(Array.from({ length: Math.min(opts.concurrency ?? 3, pieces.length) }, worker));

  const sampleRate = results[0].sampleRate;
  if (results.some((r) => r.sampleRate !== sampleRate)) throw new AIError("Audio pieces have different formats", "BAD_OUTPUT");
  const gap = silence(sampleRate, 0.6);
  const joined = new Int16Array(
    concatBytes(results.flatMap((r, i) => (i ? [new Uint8Array(gap.buffer), new Uint8Array(r.samples.buffer, r.samples.byteOffset, r.samples.byteLength)] : [new Uint8Array(r.samples.buffer, r.samples.byteOffset, r.samples.byteLength)]))).buffer,
  );
  const providers = [...new Set(results.map((r) => r.provider))];
  return {
    mp3: pcmToMp3(joined, sampleRate),
    seconds: Math.round(joined.length / sampleRate),
    provider: providers.join("+"),
    pieces: pieces.length,
  };
}
