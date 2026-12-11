"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";
import { useConfirm } from "@/components/ConfirmDialog";
import { Download, Mic, Play } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";

type Chapter = {
  id: string;
  number: number;
  title: string;
  minutes: number;
  cost: number;
  chars: number;
  audio: { url: string; download: string; seconds: number; voice: string } | null;
};

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const sum = (list: Chapter[]) => list.reduce((n, c) => n + c.cost, 0);
const fmtDuration = (s: number) => (s < 90 ? `${Math.max(10, Math.round(s / 10) * 10)} sec` : `${Math.round((s / 60) * 2) / 2} min`.replace(".5", "½"));

/** Live progress for one chapter: elapsed time against the estimate, so the page never looks frozen. */
function NarrationProgress({ label, estimate }: { label: string; estimate: number }) {
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const elapsed = Math.floor((now - started) / 1000);
  const pct = Math.min(95, Math.round((elapsed / estimate) * 100));
  const over = elapsed > estimate;
  return (
    <div className="rounded-lg bg-paper p-3 text-sm">
      <p>
        {label} — {fmtTime(elapsed)} so far
        {over ? " · taking a little longer than usual, still working…" : ` · about ${fmtDuration(estimate - elapsed)} left`}
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full bg-gold transition-all duration-1000 ${over ? "animate-pulse" : ""}`} style={{ width: `${over ? 95 : pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-soft">Keep this page open. Long chapters take a few minutes.</p>
    </div>
  );
}

export function AudiobookStudio(props: {
  bookId: string;
  chapters: Chapter[];
  voices: { id: string; label: string }[];
  /** The narrator of this audiobook (set by the first narrated chapter), or null if none yet. */
  lockedVoice: string | null;
  defaultVoice: string;
  previewCost: number;
  /** Measured narration speed (seconds per 1,000 characters) for the time estimate. */
  secondsPer1000Chars: number;
}) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [voice, setVoice] = useState(props.defaultVoice);
  const [sample, setSample] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null); // chapter id, "sample", "all" or "switch"
  const [progress, setProgress] = useState("");
  const [current, setCurrent] = useState<{ chapter: Chapter; label: string } | null>(null);
  const estimate = (ch: Chapter) => Math.max(20, Math.round((ch.chars / 1000) * props.secondsPer1000Chars));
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
      setProgress("");
      for (const [i, ch] of list.entries()) {
        setCurrent({ chapter: ch, label: list.length > 1 ? `Narrating chapter ${ch.number} (${i + 1} of ${list.length})` : `Narrating chapter ${ch.number}` });
        await api(`/api/chapters/${ch.id}/narrate`, { voice });
        router.refresh();
      }
      setCurrent(null);
      setProgress(doneText);
    } catch (e) {
      setError((e as Error).message);
      setProgress("");
      setCurrent(null);
    } finally {
      setWorking(null);
    }
  }

  async function narrateOne(ch: Chapter) {
    if (ch.audio && !(await ask({ title: `Narrate chapter ${ch.number} again?`, message: `This costs ${ch.cost} credits. The old audio is replaced.`, confirmLabel: `Narrate again · ${ch.cost} cr` }))) return;
    setWorking(ch.id);
    setProgress("");
    await narrateList([ch], "");
  }

  async function narrateAll(list: Chapter[]) {
    const time = fmtDuration(list.reduce((n, c) => n + estimate(c), 0));
    if (!(await ask({ title: `Narrate ${list.length} chapter${list.length === 1 ? "" : "s"}?`, message: `This costs ${sum(list)} credits. Keep this page open — it takes about ${time} in total.`, confirmLabel: `Narrate · ${sum(list)} cr` }))) return;
    setWorking("all");
    await narrateList(list, "All chapters narrated");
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
    await narrateList(narrated, `All narrated chapters now use ${label(voice)}`);
  }

  return (
    <div className="space-y-6">
      {confirmDialog}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-gold-soft-border bg-gold-soft p-5 text-gold-soft-text">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-surface text-ink">
            <Mic size={20} strokeWidth={1.8} aria-hidden />
          </span>
          {locked ? (
            <p className="font-serif text-[20px] font-semibold text-ink">Your audiobook narrator: {label(locked)}</p>
          ) : (
            <p className="text-[14px]">
              Not chosen yet — the first chapter you narrate sets the narrator for the whole audiobook (selected: <b>{label(voice)}</b>).
            </p>
          )}
        </div>
        {locked && <p className="text-[13px]">Every chapter uses this one voice.</p>}
      </section>

      <section className="card space-y-3">
        <h2 className="h2">1. Choose a narrator</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Narrator voice">
          {props.voices.map((v) => (
            <button
              key={v.id}
              onClick={() => chooseVoice(v.id)}
              disabled={working !== null}
              role="radio"
              aria-checked={voice === v.id}
              className={`flex min-h-14 items-center gap-3 rounded-[14px] border p-3 text-left text-[15px] font-semibold text-ink transition-colors disabled:opacity-60 ${voice === v.id ? "border-gold-soft-border bg-gold-soft" : "border-border bg-surface hover:bg-surface-soft"}`}
            >
              <span aria-hidden className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${voice === v.id ? "bg-ink text-white" : "bg-neutral-bg text-text-muted"}`}>
                <Mic size={15} strokeWidth={1.8} />
              </span>
              <span>
                {v.label}
                {v.id === locked && <span className="block text-[12px] font-normal text-text-muted">Current narrator</span>}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-secondary" onClick={playSample} disabled={working !== null}>
            {working === "sample" ? (
              <>
                <Spinner /> Making sample…
              </>
            ) : (
              <>
                <Play size={16} strokeWidth={1.8} aria-hidden /> Hear a sample · {props.previewCost} credit
              </>
            )}
          </button>
          {sample && <audio src={sample} controls autoPlay className="h-10" />}
        </div>

        {switching && (
          <div className="rounded-[14px] border border-danger/30 bg-danger-bg p-4 text-[14px]">
            <p className="font-semibold text-danger">Use {label(voice)} for the whole audiobook?</p>
            <p className="mt-1 text-danger">
              One audiobook should have one narrator. The {narrated.length} chapter{narrated.length === 1 ? "" : "s"} already narrated by{" "}
              <b>{label(locked)}</b> will be redone with <b>{label(voice)}</b> ({sum(narrated)} credits).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn-primary" onClick={switchAndRenarrate} disabled={working !== null}>
                {working === "switch" ? "Working…" : `Re-narrate all · ${sum(narrated)} cr`}
              </button>
              <button className="btn-secondary" onClick={() => setVoice(locked!)} disabled={working !== null}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h2">2. Narrate chapters</h2>
            <p className="muted">
              {narrated.length} of {props.chapters.length} chapters narrated
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {remaining.length > 0 && (
              <button className="btn-primary" onClick={() => narrateAll(remaining)} disabled={working !== null || switching}>
                {working === "all" ? "Working…" : `Narrate all remaining (${remaining.length}) · ${sum(remaining)} cr`}
              </button>
            )}
            {narrated.length > 0 && (
              <a href={`/api/books/${props.bookId}/audiobook-zip`} className="btn-secondary">
                <Download size={16} strokeWidth={1.8} aria-hidden /> Download all (.zip)
              </a>
            )}
          </div>
        </div>
        {otherVoice.length > 0 && !switching && (
          <div className="rounded-[12px] bg-warning-bg p-3 text-[14px] text-warning">
            {otherVoice.length} chapter{otherVoice.length === 1 ? " uses" : "s use"} a different voice than <b>{label(locked)}</b>. Redo{" "}
            {otherVoice.length === 1 ? "it" : "them"} so the whole audiobook sounds the same.
            <button className="btn-secondary btn-sm ml-2" onClick={() => narrateAll(otherVoice)} disabled={working !== null}>
              Redo {otherVoice.length} · {sum(otherVoice)} cr
            </button>
          </div>
        )}
        {current && <NarrationProgress key={current.chapter.id} label={current.label} estimate={estimate(current.chapter)} />}
        {progress && <p className="rounded-[10px] bg-info-bg p-3 text-[14px] text-info">{progress}</p>}
        <ErrorNote message={error} />

        <ul className="divide-y divide-border">
          {props.chapters.map((ch) => {
            const different = Boolean(locked && ch.audio && ch.audio.voice !== locked);
            return (
              <li key={ch.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-ink">
                    <span className="mr-1.5 font-serif text-gold-text">{ch.number}</span> {ch.title}
                  </p>
                  <p className={`text-[13px] ${different ? "text-danger" : "text-text-muted"}`}>
                    {ch.audio && <span className="badge-info mr-1.5">Narrated</span>}
                    {ch.audio
                      ? `${fmtTime(ch.audio.seconds)} · ${label(ch.audio.voice)}${different ? " — different voice, please redo" : ""}`
                      : `≈ ${ch.minutes} min of audio · ${ch.cost} credits · takes ≈ ${fmtDuration(estimate(ch))}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ch.audio && <audio src={ch.audio.url} controls preload="none" className="h-10 max-w-full" />}
                  {ch.audio && (
                    <a href={ch.audio.download} className="btn-secondary h-11 w-11 px-0" title="Download MP3" aria-label={`Download chapter ${ch.number} MP3`}>
                      <Download size={17} strokeWidth={1.8} aria-hidden />
                    </a>
                  )}
                  <button
                    className={ch.audio && !different ? "btn-secondary" : "btn-primary"}
                    onClick={() => narrateOne(ch)}
                    disabled={working !== null || switching}
                  >
                    {working === ch.id ? "Narrating…" : ch.audio ? `Redo · ${ch.cost} cr` : `Narrate · ${ch.cost} cr`}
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
