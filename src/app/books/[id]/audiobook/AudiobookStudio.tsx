"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";

type Chapter = {
  id: string;
  number: number;
  title: string;
  minutes: number;
  audio: { url: string; download: string; seconds: number; voice: string } | null;
};

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function AudiobookStudio(props: {
  bookId: string;
  chapters: Chapter[];
  voices: { id: string; label: string }[];
  defaultVoice: string;
  costPerChapter: number;
  previewCost: number;
}) {
  const router = useRouter();
  const [voice, setVoice] = useState(props.defaultVoice);
  const [sample, setSample] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null); // chapter id, "sample" or "all"
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const done = props.chapters.filter((c) => c.audio).length;
  const remaining = props.chapters.filter((c) => !c.audio);

  async function playSample() {
    setWorking("sample");
    setError("");
    try {
      const res = await fetch("/api/audiobook/preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voice }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Sample failed");
      setSample(URL.createObjectURL(await res.blob()));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(null);
    }
  }

  async function chooseVoice(v: string) {
    setVoice(v);
    setSample(null);
    // Remember the choice for this book (free)
    await api(`/api/books/${props.bookId}`, { settings: { narratorVoice: v } }, "PATCH").catch(() => {});
  }

  async function narrate(ch: Chapter) {
    await api(`/api/chapters/${ch.id}/narrate`, { voice });
  }

  async function narrateOne(ch: Chapter) {
    if (ch.audio && !confirm(`Narrate chapter ${ch.number} again for ${props.costPerChapter} credits? The old audio is replaced.`)) return;
    setWorking(ch.id);
    setError("");
    try {
      await narrate(ch);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(null);
    }
  }

  async function narrateAll() {
    if (!confirm(`Narrate ${remaining.length} chapters for ${remaining.length * props.costPerChapter} credits? Keep this page open — it takes about 1 minute per chapter.`)) return;
    setWorking("all");
    setError("");
    try {
      for (const [i, ch] of remaining.entries()) {
        setProgress(`Narrating chapter ${ch.number} (${i + 1} of ${remaining.length})…`);
        await narrate(ch);
        router.refresh();
      }
      setProgress("All chapters narrated ✓");
    } catch (e) {
      setError((e as Error).message);
      setProgress("");
    } finally {
      setWorking(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="card space-y-3">
        <h2 className="font-serif text-lg font-bold">1. Choose a narrator</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {props.voices.map((v) => (
            <button
              key={v.id}
              onClick={() => chooseVoice(v.id)}
              className={`rounded-xl border p-3 text-left text-sm font-semibold ${voice === v.id ? "border-gold bg-gold-soft" : "border-line bg-white"}`}
            >
              🎙️ {v.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-outline" onClick={playSample} disabled={working !== null}>
            {working === "sample" ? "Making sample…" : `▶ Hear a sample · ${props.previewCost} credit`}
          </button>
          {sample && <audio src={sample} controls autoPlay className="h-10" />}
        </div>
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold">2. Narrate chapters</h2>
            <p className="muted">
              {done} of {props.chapters.length} chapters narrated
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {remaining.length > 0 && (
              <button className="btn-gold" onClick={narrateAll} disabled={working !== null}>
                {working === "all" ? "Working…" : `Narrate all remaining (${remaining.length}) · ${remaining.length * props.costPerChapter} cr`}
              </button>
            )}
            {done > 0 && (
              <a href={`/api/books/${props.bookId}/audiobook-zip`} className="btn-outline">
                ⬇ Download all (.zip)
              </a>
            )}
          </div>
        </div>
        {progress && <p className="rounded-lg bg-paper p-2 text-sm">{progress}</p>}
        <ErrorNote message={error} />

        <ul className="divide-y divide-line">
          {props.chapters.map((ch) => (
            <li key={ch.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="font-semibold">
                  {ch.number}. {ch.title}
                </p>
                <p className="text-xs text-ink-soft">
                  {ch.audio ? `🎧 ${fmtTime(ch.audio.seconds)} · ${props.voices.find((v) => v.id === ch.audio!.voice)?.label ?? ""}` : `≈ ${ch.minutes} min of audio`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ch.audio && <audio src={ch.audio.url} controls preload="none" className="h-10 max-w-full" />}
                {ch.audio && (
                  <a href={ch.audio.download} className="btn-outline px-3 py-2" title="Download MP3">
                    ⬇
                  </a>
                )}
                <button className={ch.audio ? "btn-outline py-2" : "btn-primary py-2"} onClick={() => narrateOne(ch)} disabled={working !== null}>
                  {working === ch.id ? "Narrating… (~1 min)" : ch.audio ? "↻ Redo" : `Narrate · ${props.costPerChapter} cr`}
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
