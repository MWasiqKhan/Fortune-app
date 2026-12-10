import "server-only";
import * as lame from "@breezystack/lamejs";

// The package exposes the encoder as a named export (ESM) or under `default` depending on the bundler.
const Mp3Encoder = lame.Mp3Encoder ?? (lame as unknown as { default: typeof lame }).default.Mp3Encoder;

/** Read a PCM WAV file (16-bit). Returns mono samples + sample rate. */
export function parseWav(bytes: Uint8Array): { samples: Int16Array; sampleRate: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== "RIFF" || tag(8) !== "WAVE") throw new Error("Not a WAV file");
  let offset = 12;
  let sampleRate = 24000;
  let channels = 1;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    let size = view.getUint32(offset + 4, true);
    const start = offset + 8;
    if (id === "fmt ") {
      channels = view.getUint16(start + 2, true);
      sampleRate = view.getUint32(start + 4, true);
    } else if (id === "data") {
      // Some encoders write 0/0xFFFFFFFF for streaming WAVs — use what's actually there.
      if (size === 0 || start + size > bytes.length) size = bytes.length - start;
      const all = new Int16Array(bytes.buffer.slice(bytes.byteOffset + start, bytes.byteOffset + start + (size - (size % 2))));
      if (channels === 1) return { samples: all, sampleRate };
      const mono = new Int16Array(Math.floor(all.length / channels));
      for (let i = 0; i < mono.length; i++) mono[i] = all[i * channels];
      return { samples: mono, sampleRate };
    }
    offset = start + size + (size % 2);
  }
  throw new Error("WAV has no data");
}

/** Raw 16-bit mono PCM → MP3. */
export function pcmToMp3(samples: Int16Array, sampleRate: number, kbps = 64): Uint8Array {
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const parts: Uint8Array[] = [];
  const block = 1152 * 20;
  for (let i = 0; i < samples.length; i += block) {
    const out = encoder.encodeBuffer(samples.subarray(i, i + block));
    if (out.length) parts.push(new Uint8Array(out));
  }
  const end = encoder.flush();
  if (end.length) parts.push(new Uint8Array(end));
  return concatBytes(parts);
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Half a second of silence between chunks, as raw PCM. */
export const silence = (sampleRate: number, seconds = 0.5) => new Int16Array(Math.round(sampleRate * seconds));

/** Split long text into pieces of at most `max` characters, at paragraph / sentence boundaries. */
export function splitForSpeech(text: string, max: number): string[] {
  const paragraphs = text.split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  const push = () => {
    if (current.trim()) chunks.push(current.trim());
    current = "";
  };
  for (const para of paragraphs) {
    if ((current + "\n\n" + para).length <= max) {
      current = current ? `${current}\n\n${para}` : para;
      continue;
    }
    push();
    if (para.length <= max) {
      current = para;
      continue;
    }
    for (const sentence of para.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) ?? [para]) {
      if ((current + sentence).length > max) push();
      current += sentence.length > max ? sentence.slice(0, max) : sentence;
    }
  }
  push();
  return chunks;
}
