"use client";

import { useMemo, useState } from "react";
import { diffWords } from "@/lib/diff";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api, downloadPost } from "@/lib/client";
import { useConfirm } from "@/components/ConfirmDialog";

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
        <div className="flex gap-2">
          <button className={source === "text" ? "btn-primary" : "btn-outline"} onClick={() => setSource("text")}>Paste text</button>
          <button
            className={source === "chapter" ? "btn-primary" : "btn-outline"}
            onClick={() => setSource("chapter")}
            disabled={props.chapters.length === 0}
            title={props.chapters.length === 0 ? "Write a chapter first" : ""}
          >
            Pick a chapter
          </button>
        </div>

        {source === "text" ? (
          <div className="space-y-2">
            <label className="btn-outline inline-flex cursor-pointer py-1.5 text-sm">
              {reading ? "Reading…" : "📄 Upload a Word document (.docx)"}
              <input type="file" accept=".docx,.txt,.md" className="hidden" disabled={reading} onChange={(e) => upload(e.target.files?.[0])} />
            </label>
            {docName && <span className="ml-2 text-xs text-ink-soft">{docName}</span>}
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} className="input prose-book" placeholder="Paste your text here — or upload a .docx above…" />
          </div>
        ) : (
          <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} className="input">
            {props.chapters.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        )}

        <div className="grid gap-2 sm:grid-cols-3">
          {props.modes.map((m) => (
            <label key={m.id} className={`cursor-pointer rounded-xl border p-3 ${mode === m.id ? "border-gold bg-gold-soft" : "border-line bg-white"}`}>
              <input type="radio" name="mode" value={m.id} checked={mode === m.id} onChange={() => setMode(m.id)} className="sr-only" />
              <span className="block text-sm font-semibold">{m.label}</span>
              <span className="block text-xs text-ink-soft">{m.description}</span>
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className={`text-sm ${tooLong ? "text-red-700" : "text-ink-soft"}`}>
            {words.toLocaleString()} words {tooLong ? `— max ${props.maxWords.toLocaleString()}` : `· ${cost} credits`}
          </span>
          <button className="btn-gold" onClick={run} disabled={loading || words === 0 || tooLong}>
            {loading ? "Editing… (can take ~1 min)" : `Run ${props.modes.find((m) => m.id === mode)?.label}`}
          </button>
        </div>
        <ErrorNote message={error} />
      </div>

      {result && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card">
            <h2 className="mb-2 font-semibold text-ink-soft">Original</h2>
            <div className="prose-book max-h-[70vh] overflow-y-auto text-ink-soft">{result.original}</div>
          </section>
          <section className="card border-gold">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{result.mode === "developmental" ? "Editor's feedback" : "Edited version"}</h2>
              <div className="flex gap-2">
                <button className="btn-outline py-1.5" onClick={() => navigator.clipboard.writeText(result.result)}>Copy</button>
                {result.mode !== "developmental" && (
                  <button className="btn-outline py-1.5" onClick={() => downloadPost("/api/editing/docx", { text: result.result, name: docName || "edited" }).catch((e) => setError((e as Error).message))}>
                    ⬇ .docx
                  </button>
                )}
                {source === "chapter" && result.mode !== "developmental" && (
                  <button className="btn-primary py-1.5" onClick={applyToChapter} disabled={applied}>
                    {applied ? "Applied ✓" : "Apply to chapter"}
                  </button>
                )}
              </div>
            </div>
            {diff && showChanges ? (
              <div className="prose-book max-h-[70vh] overflow-y-auto whitespace-pre-wrap">
                {diff.map((p, i) =>
                  p.t === "=" ? (
                    <span key={i}>{p.s}</span>
                  ) : p.t === "-" ? (
                    <del key={i} className="rounded bg-red-100 text-red-700">{p.s}</del>
                  ) : (
                    <ins key={i} className="rounded bg-green-100 text-green-800 no-underline">{p.s}</ins>
                  ),
                )}
              </div>
            ) : (
              <div className="prose-book max-h-[70vh] overflow-y-auto whitespace-pre-wrap">{result.result}</div>
            )}
            {diff && (
              <label className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
                <input type="checkbox" checked={showChanges} onChange={(e) => setShowChanges(e.target.checked)} />
                Highlight changes ({changes} change{changes === 1 ? "" : "s"}: <span className="text-red-700 line-through">removed</span>{" "}
                <span className="text-green-800">added</span>)
              </label>
            )}
            {applied && (
              <p className="mt-2 text-xs text-green-800">Saved into the chapter ✓ The old text is in the chapter&apos;s Version history.</p>
            )}
            {Math.abs(lengthChange) > 0.1 && (
              <p className="mt-3 rounded-lg bg-gold-soft p-2 text-xs">
                ⚠️ The edited text is {Math.round(Math.abs(lengthChange) * 100)}% {lengthChange < 0 ? "shorter" : "longer"} ({result.words.toLocaleString()} →{" "}
                {editedWords.toLocaleString()} words). Check that nothing important was {lengthChange < 0 ? "cut" : "added"} before you apply it.
              </p>
            )}
            <p className="mt-3 text-xs text-ink-soft">Used {result.cost} credits for {result.words.toLocaleString()} words.</p>
          </section>
        </div>
      )}
    </div>
  );
}
