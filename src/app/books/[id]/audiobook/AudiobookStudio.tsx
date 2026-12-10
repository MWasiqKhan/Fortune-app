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
  cost: number;
  audio: { url: string; download: string; seconds: number; voice: string } | null;
};

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const sum = (list: Chapter[]) => list.reduce((n, c) => n + c.cost, 0);

export function AudiobookStudio(props: {
  bookId: string;
  chapters: Chapter[];
  voices: { id: string; label: string }[];
  /** The narrator of this audiobook (set by the first narrated chapter), or null if none yet. */
  lockedVoice: string | null;
  defaultVoice: string;
  previewCost: number;
}) {
  const router = useRouter();
  const [voice, setVoice] = useState(props.defaultVoice);
  const [sample, setSample] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null); // chapter id, "sample", "all" or "switch"
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");

  const label = (id: string | null | undefined) => props.voices.find((v) => v.id === id)?.label ?? "";
  const locked = props.lockedVoice;
  const narrated = props.chapters.filter((c) => c.audio);
  const remaining = props.chapters.filter((c) => !c.audio);
  // Chapters narrated with another voice (made before the narrator was locked, or a switch that was not finished)
  const otherVoice = locked ? narrated.filter((c) => c.audio!.voice !== locked) : [];
  // The author picked a different narrator than the one the audiobook already uses
  const switching = Boolean(locked && voice !== locked && narrated.length > 0);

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
    setError("");
    if (locked && narrated.length > 0) return; // needs confirmation (see the warning box)
    // Nothing narrated yet: just remember the choice (free)
    if (locked) await api(`/api/books/${props.bookId}/audiobook-voice`, { voice: v }).catch(() => {});
    else await api(`/api/books/${props.bookId}`, { settings: { narratorVoice: v } }, "PATCH").catch(() => {});
    router.refresh();
  }

  async function narrateList(list: Chapter[], doneText: string) {
    setError("");
    try {
      for (const [i, ch] of list.entries()) {
        setProgress(`Narrating chapter ${ch.number} (${i + 1} of ${list.length})…`);
        await api(`/api/chapters/${ch.id}/narrate`, { voice });
        router.refresh();
      }
      setProgress(doneText);
    } catch (e) {
      setError((e as Error).message);
      setProgress("");
    } finally {
      setWorking(null);
    }
  }

  async function narrateOne(ch: Chapter) {
    if (ch.audio && !confirm(`Narrate chapter ${ch.number} again for ${ch.cost} credits? The old audio is replaced.`)) return;
    setWorking(ch.id);
    setProgress("");
    await narrateList([ch], "");
  }

  async function narrateAll(list: Chapter[]) {
    if (!confirm(`Narrate ${list.length} chapter${list.length === 1 ? "" : "s"} for ${sum(list)} credits? Keep this page open — it takes about 1 minute per chapter.`)) return;
    setWorking("all");
    await narrateList(list, "All chapters narrated ✓");
  }

  async function switchAndRenarrate() {
    setWorking("switch");
    setError("");
    try {
      await api(`/api/books/${props.bookId}/audiobook-voice`, { voice });
    } catch (e) {
      setError((e as Error).message);
      setWorking(null);
      return;
    }
    await narrateList(props.chapters, `All chapters narrated by ${label(voice)} ✓`);
  }

  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-center justify-between gap-3 border-gold bg-gold-soft">
        <div>
          <p className="text-xs font-semibold tracking-wide text-ink-soft uppercase">Narrator of this audiobook</p>
          {locked ? (
            <p className="font-serif text-xl font-bold">🎙️ {label(locked)}</p>
          ) : (
            <p className="text-sm">
              Not chosen yet — the first chapter you narrate sets the narrator for the whole audiobook (selected: <b>{label(voice)}</b>).
            </p>
          )}
        </div>
        {locked && <p className="text-xs text-ink-soft">Every chapter uses this one voice.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="font-serif text-lg font-bold">1. Choose a narrator</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {props.voices.map((v) => (
            <button
              key={v.id}
              onClick={() => chooseVoice(v.id)}
              disabled={working !== null}
              className={`rounded-xl border p-3 text-left text-sm font-semibold ${voice === v.id ? "border-gold bg-gold-soft" : "border-line bg-white"}`}
            >
              🎙️ {v.label} {v.id === locked && <span className="text-xs font-normal text-ink-soft">(current)</span>}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-outline" onClick={playSample} disabled={working !== null}>
            {working === "sample" ? "Making sample…" : `▶ Hear a sample · ${props.previewCost} credit`}
          </button>
          {sample && <audio src={sample} controls autoPlay className="h-10" />}
        </div>

        {switching && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
            <p className="font-semibold text-red-800">This will make your audiobook use different voices.</p>
            <p className="mt-1 text-red-800">
              {narrated.length} chapter{narrated.length === 1 ? " is" : "s are"} narrated by <b>{label(locked)}</b>. Re-narrate all{" "}
              {props.chapters.length} chapters with <b>{label(voice)}</b>? ({sum(props.chapters)} credits)
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-primary py-2" onClick={switchAndRenarrate} disabled={working !== null}>
                {working === "switch" ? "Working…" : `Re-narrate all with ${label(voice)} · ${sum(props.chapters)} cr`}
              </button>
              <button className="btn-outline py-2" onClick={() => setVoice(locked!)} disabled={working !== null}>
                Cancel — keep {label(locked)}
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-bold">2. Narrate chapters</h2>
            <p className="muted">
              {narrated.length} of {props.chapters.length} chapters narrated
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {remaining.length > 0 && (
              <button className="btn-gold" onClick={() => narrateAll(remaining)} disabled={working !== null || switching}>
                {working === "all" ? "Working…" : `Narrate all remaining (${remaining.length}) · ${sum(remaining)} cr`}
              </button>
            )}
            {narrated.length > 0 && (
              <a href={`/api/books/${props.bookId}/audiobook-zip`} className="btn-outline">
                ⬇ Download all (.zip)
              </a>
            )}
          </div>
        </div>
        {otherVoice.length > 0 && !switching && (
          <div className="rounded-lg bg-gold-soft p-3 text-sm">
            ⚠️ {otherVoice.length} chapter{otherVoice.length === 1 ? " uses" : "s use"} a different voice than <b>{label(locked)}</b>. Redo{" "}
            {otherVoice.length === 1 ? "it" : "them"} so the whole audiobook sounds the same.
            <button className="btn-outline ml-2 py-1.5" onClick={() => narrateAll(otherVoice)} disabled={working !== null}>
              Redo {otherVoice.length} · {sum(otherVoice)} cr
            </button>
          </div>
        )}
        {progress && <p className="rounded-lg bg-paper p-2 text-sm">{progress}</p>}
        <ErrorNote message={error} />

        <ul className="divide-y divide-line">
          {props.chapters.map((ch) => {
            const different = Boolean(locked && ch.audio && ch.audio.voice !== locked);
            return (
              <li key={ch.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {ch.number}. {ch.title}
                  </p>
                  <p className={`text-xs ${different ? "text-red-700" : "text-ink-soft"}`}>
                    {ch.audio
                      ? `🎧 ${fmtTime(ch.audio.seconds)} · ${label(ch.audio.voice)}${different ? " — different voice, please redo" : ""}`
                      : `≈ ${ch.minutes} min of audio · ${ch.cost} credits`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ch.audio && <audio src={ch.audio.url} controls preload="none" className="h-10 max-w-full" />}
                  {ch.audio && (
                    <a href={ch.audio.download} className="btn-outline px-3 py-2" title="Download MP3">
                      ⬇
                    </a>
                  )}
                  <button
                    className={ch.audio && !different ? "btn-outline py-2" : "btn-primary py-2"}
                    onClick={() => narrateOne(ch)}
                    disabled={working !== null || switching}
                  >
                    {working === ch.id ? "Narrating… (~1 min)" : ch.audio ? `↻ Redo · ${ch.cost} cr` : `Narrate · ${ch.cost} cr`}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
