"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api } from "@/lib/client";
import { isCompleteChapter } from "@/lib/chapter-check";
import { VersionHistory } from "./VersionHistory";
import { useConfirm } from "@/components/ConfirmDialog";
import { Spinner } from "@/components/ui/Spinner";

const ERROR_MARKER = "[[FP_ERROR]]";
const RESET_MARKER = "[[FP_RESET]]";

/** The text to show: everything after the last "reset" marker, up to an error marker. */
function visibleText(raw: string) {
  const r = raw.lastIndexOf(RESET_MARKER);
  let t = r >= 0 ? raw.slice(r + RESET_MARKER.length) : raw;
  const e = t.indexOf(ERROR_MARKER);
  if (e >= 0) t = t.slice(0, e);
  return t.trimStart();
}

type Chapter = { id: string; number: number; title: string; summary: string; content: string };

export function ChapterEditor({ chapter, cost, unit = { one: "chapter", One: "Chapter" } }: { chapter: Chapter; cost: number; unit?: { one: string; One: string } }) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [title, setTitle] = useState(chapter.title);
  const [summary, setSummary] = useState(chapter.summary);
  const [content, setContent] = useState(chapter.content);
  const [saved, setSaved] = useState({ title: chapter.title, summary: chapter.summary, content: chapter.content });
  const [instructions, setInstructions] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);

  const dirty = title !== saved.title || summary !== saved.summary || content !== saved.content;
  const words = content.trim() ? content.trim().split(/\s+/).length : 0;

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api(`/api/chapters/${chapter.id}`, { title, summary, content }, "PATCH");
      setSaved({ title, summary, content });
      setNotice("Saved.");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function generate() {
    if (content.trim() && !(await ask({ title: `Regenerate this ${unit.one}?`, message: `This costs ${cost} credits. The current text is replaced (it stays in Version history).`, confirmLabel: `Regenerate · ${cost} cr` }))) return;
    if (dirty && (title !== saved.title || summary !== saved.summary)) {
      // Use the latest title/summary for the generation.
      await api(`/api/chapters/${chapter.id}`, { title, summary }, "PATCH");
    }
    setError("");
    setNotice("");
    setStreaming(true);
    const before = content;
    setContent("");
    try {
      const res = await fetch(`/api/chapters/${chapter.id}/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ instructions }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || "Generation failed");
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let text = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
        setContent(visibleText(text));
        if (textRef.current) textRef.current.scrollTop = textRef.current.scrollHeight;
      }
      const markerAt = text.indexOf(ERROR_MARKER);
      if (markerAt >= 0) {
        setContent(before);
        throw new Error(text.slice(markerAt + ERROR_MARKER.length).trim());
      }
      const final = visibleText(text).trim();
      setContent(final);
      setSaved({ title, summary, content: final });
      setNotice(`${unit.One} written and saved.`);
    } catch (e) {
      setContent((c) => c || before);
      setError((e as Error).message);
    } finally {
      setStreaming(false);
      router.refresh();
    }
  }

  const saveButton = (
    <button className="btn-primary" onClick={save} disabled={!dirty || saving || streaming}>
      {saving ? "Saving…" : "Save (free)"}
    </button>
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      {confirmDialog}
      {/* Reading column */}
      <div className="card min-w-0 p-0">
        <div className="px-6 pt-6">
          <p className="eyebrow">
            {unit.One} {chapter.number}
          </p>
          <label htmlFor="chapter-title" className="sr-only">
            {unit.One} title
          </label>
          <input
            id="chapter-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full border-0 bg-transparent p-0 font-serif text-[28px] leading-tight font-semibold text-ink outline-none focus:ring-0"
            disabled={streaming}
          />
        </div>
        <div className="px-6 pt-4">
          <ErrorNote message={error} />
          {notice && !error && (
            <p role="status" className="rounded-[10px] bg-success-bg p-3 text-[14px] text-success">
              {notice}
            </p>
          )}
        </div>
        <label htmlFor="chapter-text" className="sr-only">
          {unit.One} text
        </label>
        {/* The text scrolls inside its own box, so the save bar below never covers any words */}
        <textarea
          id="chapter-text"
          ref={textRef}
          value={content}
          onChange={(e) => {
            setContent(e.target.value);
            setNotice("");
          }}
          readOnly={streaming}
          className="prose-book mx-auto block h-[calc(100vh-300px)] min-h-[420px] w-full resize-none border-0 bg-transparent px-6 py-5 text-text outline-none focus:ring-0"
          placeholder={`Click “Generate ${unit.one}”, or write your own text here.`}
        />
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-[18px] border-t border-border bg-surface-soft px-6 py-3">
          <span className="flex flex-wrap items-center gap-3 text-[13px] text-text-muted">
            <span>{words.toLocaleString()} words</span>
            {!streaming && content.trim() && !isCompleteChapter(content) && <span className="badge-danger">Last sentence is not finished</span>}
            {dirty && !streaming && <span className="badge-warning">Unsaved changes</span>}
            {streaming && <span className="badge-info">Writing…</span>}
          </span>
          {saveButton}
        </div>
      </div>

      {/* AI side panel */}
      <aside className="space-y-4 lg:sticky lg:top-6">
        <section className="card space-y-4">
          <h2 className="font-serif text-[18px] font-semibold">AI writer</h2>
          <div>
            <label className="label" htmlFor="chapter-brief">
              {unit.One} brief
            </label>
            <textarea id="chapter-brief" value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} className="input" disabled={streaming} />
            <p className="meta mt-1">What happens {unit.one === "page" ? "on this page" : "in this chapter"} — used by the AI.</p>
          </div>
          <div>
            <label className="label" htmlFor="chapter-instructions">
              Extra instructions (optional)
            </label>
            <input
              id="chapter-instructions"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="input"
              maxLength={1000}
              placeholder="e.g. more dialogue, simpler language…"
              disabled={streaming}
            />
          </div>
          <button className={`${content.trim() ? "btn-secondary" : "btn-primary"} w-full`} onClick={generate} disabled={streaming}>
            {streaming ? (
              <>
                <Spinner /> Writing… (you can watch it appear)
              </>
            ) : (
              `${content.trim() ? "Regenerate" : `Generate ${unit.one}`} · ${cost} credits`
            )}
          </button>
        </section>

        <VersionHistory
          chapterId={chapter.id}
          disabled={streaming}
          onRestored={(restored) => {
            setContent(restored);
            setSaved((s) => ({ ...s, content: restored }));
            setNotice("Older version restored (the text before it is in Version history).");
            router.refresh();
          }}
        />
      </aside>
    </div>
  );
}
