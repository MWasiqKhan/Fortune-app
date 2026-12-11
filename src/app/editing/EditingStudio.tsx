"use client";

import { useMemo, useState } from "react";
import { diffWords } from "@/lib/diff";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api, downloadPost } from "@/lib/client";
import { useConfirm } from "@/components/ConfirmDialog";
import { Copy, Download } from "lucide-react";
import { FileDrop } from "@/components/ui/FileDrop";
import { Spinner } from "@/components/ui/Spinner";

type Mode = { id: string; label: string; description: string };
type ChapterOpt = { id: string; label: string; words: number };
type Result = { original: string; result: string; cost: number; words: number; mode: string };

const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export function EditingStudio(props: {
  modes: Mode[];
  chapters: ChapterOpt[];
  initialChapterId?: string;
  pricePer1000: number;
  maxWords: number;
}) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [source, setSource] = useState<"text" | "chapter">(props.initialChapterId ? "chapter" : "text");
  const [text, setText] = useState("");
  const [chapterId, setChapterId] = useState(props.initialChapterId ?? props.chapters[0]?.id ?? "");
  const [mode, setMode] = useState(props.modes[0].id);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [applied, setApplied] = useState(false);
  const [showChanges, setShowChanges] = useState(true);
  const [docName, setDocName] = useState(""); // the uploaded .docx, so the edit can be downloaded as .docx too
  const [reading, setReading] = useState(false);

  /** Read an uploaded Word / text file into the text box (free). */
  async function upload(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch("/api/manuscript/text", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!res.ok || data.text === undefined) throw new Error(data.error || `Could not read the file (${res.status})`);
      setText(data.text);
      setDocName(file.name);
      setSource("text");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReading(false);
    }
  }

  const chapter = props.chapters.find((c) => c.id === chapterId);
  const words = source === "text" ? countWords(text) : chapter?.words ?? 0;
  const cost = Math.max(1, Math.ceil(words / 1000)) * props.pricePer1000;
  const tooLong = words > props.maxWords;

  async function run() {
    setLoading(true);
    setError("");
    setResult(null);
    setApplied(false);
    try {
      const r = await api<Result>("/api/editing", source === "text" ? { mode, text } : { mode, chapterId });
      setResult(r);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function applyToChapter() {
    if (!result || !chapterId) return;
    if (!(await ask({ title: "Apply the edit to the chapter?", message: "The chapter text is replaced with the edited version. The current text is kept in the chapter's Version history.", confirmLabel: "Apply to chapter" }))) return;
    setError("");
    try {
      await api(`/api/chapters/${chapterId}`, { content: result.result, reason: "edit" }, "PATCH");
      setApplied(true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const diff = useMemo(() => (result && result.mode !== "developmental" ? diffWords(result.original, result.result) : null), [result]);
  const changes = diff?.filter((p) => p.t !== "=" && p.s.trim()).length ?? 0;
  // Edits should keep the length: warn if the edited text is more than 10% shorter or longer
  const editedWords = result && result.mode !== "developmental" ? countWords(result.result) : 0;
  const lengthChange = result && editedWords ? (editedWords - result.words) / result.words : 0;

  return (
    <div className="space-y-6">
      {confirmDialog}
      <div className="card space-y-4">
        <div role="tablist" aria-label="What to edit" className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-surface-soft p-1">
          {([["text", "Paste or upload text"], ["chapter", "Pick a chapter"]] as const).map(([id, label]) => (
            <button
              key={id}
              role="tab"
              type="button"
              aria-selected={source === id}
              onClick={() => setSource(id)}
              disabled={id === "chapter" && props.chapters.length === 0}
              title={id === "chapter" && props.chapters.length === 0 ? "Write a chapter first" : undefined}
              className={`min-h-10 rounded-lg px-4 text-[14px] font-semibold transition-colors disabled:opacity-50 ${source === id ? "bg-surface text-ink shadow-card" : "text-text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>

        {source === "text" ? (
          <div className="space-y-2">
            <FileDrop accept=".docx,.txt,.md" disabled={reading} label={reading ? "Reading…" : docName || "Upload a Word document (.docx) — or drop it here"} hint="Word, text or Markdown. Your text appears below." onFile={(file) => upload(file)} />
            <label htmlFor="edit-text" className="label mt-2">
              Text to edit
            </label>
            <textarea id="edit-text" value={text} onChange={(e) => setText(e.target.value)} rows={10} className="input font-serif text-[17px] leading-relaxed" placeholder="Paste your text here…" />
          </div>
        ) : (
          <select aria-label="Chapter to edit" value={chapterId} onChange={(e) => setChapterId(e.target.value)} className="input">
            {props.chapters.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        )}

        <fieldset>
          <legend className="label">Type of edit</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {props.modes.map((m) => (
              <label
                key={m.id}
                className={`flex cursor-pointer gap-3 rounded-[14px] border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-gold-strong ${mode === m.id ? "border-gold-soft-border bg-gold-soft" : "border-border bg-surface hover:bg-surface-soft"}`}
              >
                <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="sr-only" />
                <span aria-hidden className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${mode === m.id ? "border-ink" : "border-border-strong"}`}>
                  {mode === m.id && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
                </span>
                <span>
                  <span className="block text-[15px] font-semibold text-ink">{m.label}</span>
                  <span className="block text-[13px] text-text-muted">{m.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={`text-[14px] ${tooLong ? "text-danger" : "text-text-muted"}`}>
            {words.toLocaleString()} words {tooLong ? `— max ${props.maxWords.toLocaleString()}` : `· ${cost} credits`}
          </span>
          <button className="btn-primary" onClick={run} disabled={loading || words === 0 || tooLong}>
            {loading ? (
              <>
                <Spinner /> Editing… (can take ~1 min)
              </>
            ) : (
              `Run ${props.modes.find((m) => m.id === mode)?.label} · ${cost} cr`
            )}
          </button>
        </div>
        <ErrorNote message={error} />
      </div>

      {result && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card">
            <h2 className="mb-3 font-serif text-[18px] font-semibold text-text-muted">Original</h2>
            <div className="max-h-[70vh] overflow-y-auto font-serif text-[17px] leading-[1.75] whitespace-pre-wrap text-text-muted">{result.original}</div>
          </section>
          <section className="card border-gold-soft-border">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-serif text-[18px] font-semibold">{result.mode === "developmental" ? "Editor's feedback" : "Edited version"}</h2>
              <div className="flex gap-2">
                <button className="btn-secondary btn-sm" onClick={() => navigator.clipboard.writeText(result.result)}>
                  <Copy size={15} strokeWidth={1.8} aria-hidden /> Copy
                </button>
                {result.mode !== "developmental" && (
                  <button className="btn-secondary btn-sm" onClick={() => downloadPost("/api/editing/docx", { text: result.result, name: docName || "edited" }).catch((e) => setError((e as Error).message))}>
                    <Download size={15} strokeWidth={1.8} aria-hidden /> .docx
                  </button>
                )}
                {source === "chapter" && result.mode !== "developmental" && (
                  <button className="btn-primary btn-sm" onClick={applyToChapter} disabled={applied}>
                    {applied ? "Applied" : "Apply to chapter"}
                  </button>
                )}
              </div>
            </div>
            {diff && showChanges ? (
              <div className="max-h-[70vh] overflow-y-auto font-serif text-[17px] leading-[1.75] whitespace-pre-wrap">
                {diff.map((p, i) =>
                  p.t === "=" ? (
                    <span key={i}>{p.s}</span>
                  ) : p.t === "-" ? (
                    <del key={i} className="rounded bg-danger-bg text-danger line-through">{p.s}</del>
                  ) : (
                    <ins key={i} className="rounded bg-success-bg text-success no-underline">{p.s}</ins>
                  ),
                )}
              </div>
            ) : (
              <div className="max-h-[70vh] overflow-y-auto font-serif text-[17px] leading-[1.75] whitespace-pre-wrap">{result.result}</div>
            )}
            {diff && (
              <label className="mt-3 flex min-h-11 items-center gap-2 text-[13px] text-text-muted">
                <input type="checkbox" checked={showChanges} onChange={(e) => setShowChanges(e.target.checked)} />
                Highlight changes ({changes} change{changes === 1 ? "" : "s"}: <span className="text-danger line-through">removed</span>{" "}
                <span className="text-success">added</span>)
              </label>
            )}
            {applied && (
              <p className="mt-2 text-[13px] text-success">Saved into the chapter. The old text is in the chapter&apos;s Version history.</p>
            )}
            {Math.abs(lengthChange) > 0.1 && (
              <p className="mt-3 rounded-[10px] bg-warning-bg p-3 text-[13px] text-warning">
                The edited text is {Math.round(Math.abs(lengthChange) * 100)}% {lengthChange < 0 ? "shorter" : "longer"} ({result.words.toLocaleString()} →{" "}
                {editedWords.toLocaleString()} words). Check that nothing important was {lengthChange < 0 ? "cut" : "added"} before you apply it.
              </p>
            )}
            <p className="meta mt-3">Used {result.cost} credits for {result.words.toLocaleString()} words.</p>
          </section>
        </div>
      )}
    </div>
  );
}
