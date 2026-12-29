"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api, downloadPost } from "@/lib/client";
import { useConfirm } from "@/components/ConfirmDialog";
import { Download, MoreHorizontal } from "lucide-react";
import { Spinner } from "@/components/ui/Spinner";

type Unit = { one: string; many: string; One: string; Many: string };
const CHAPTER_UNIT: Unit = { one: "chapter", many: "chapters", One: "Chapter", Many: "Chapters" };

export function OutlineButton({
  bookId,
  hasChapters,
  cost,
  defaultCount,
  unit = CHAPTER_UNIT,
  min = 3,
  max = 30,
}: {
  bookId: string;
  hasChapters: boolean;
  cost: number;
  defaultCount: number;
  /** "pages" for picture books */
  unit?: Unit;
  min?: number;
  max?: number;
}) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [count, setCount] = useState(defaultCount);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function run() {
    if (hasChapters && !(await ask({ title: "Generate a new outline?", message: `This replaces ALL current ${unit.many}, including the text you already wrote. The Story Bible is rebuilt too.`, confirmLabel: `New outline · ${cost} cr`, danger: true }))) return;
    setLoading(true);
    setError("");
    try {
      await api(`/api/books/${bookId}/outline`, { chapterCount: count });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-2 sm:items-end">
      {confirmDialog}
      <div className="flex items-center gap-2">
        <label className="text-sm text-ink-soft" htmlFor="count">{unit.Many}</label>
        <input id="count" type="number" min={min} max={max} value={count} onChange={(e) => setCount(Number(e.target.value))} className="input w-20" />
        <button className={hasChapters ? "btn-outline" : "btn-primary"} onClick={run} disabled={loading}>
          {loading ? "Writing outline…" : `${hasChapters ? "New outline" : "Generate outline"} · ${cost} cr`}
        </button>
      </div>
      <ErrorNote message={error} compact />
    </div>
  );
}

type Option = { id: string; label: string; only?: string[] };

/** Who the book is for + chapter length. Used in every AI prompt for this book. */
export function BookBasicsForm(props: {
  bookId: string;
  audience: string;
  audienceNote: string;
  chapterLength: string;
  audiences: Option[];
  lengths: Option[];
}) {
  const router = useRouter();
  const legacy = !props.audiences.some((a) => a.id === props.audience);
  const [audience, setAudience] = useState(legacy ? "" : props.audience);
  const [note, setNote] = useState(props.audienceNote);
  const [length, setLength] = useState(props.chapterLength);
  // The picture-book length is only offered for young children
  const allowed = props.lengths.filter((l) => !l.only || l.only.includes(audience));
  function pickAudience(a: string) {
    setAudience(a);
    const only = props.lengths.find((l) => l.id === length)?.only;
    if (only && !only.includes(a)) setLength("short");
  }
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = audience !== (legacy ? "" : props.audience) || note !== props.audienceNote || length !== props.chapterLength;

  async function save() {
    setSaving(true);
    setMsg("");
    try {
      await api(`/api/books/${props.bookId}`, { ...(audience ? { audience } : {}), audienceNote: note, chapterLength: length }, "PATCH");
      setMsg("Saved");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <div>
        <label className="label">Who is it for?</label>
        <select value={audience} onChange={(e) => pickAudience(e.target.value)} className="input">
          <option value="" disabled>Choose an age group…</option>
          {props.audiences.map((a) => (
            <option key={a.id} value={a.id}>{a.label}</option>
          ))}
        </select>
        {legacy && (
          <p className="mt-1 text-xs text-danger">
            Currently: &quot;{props.audience}&quot;. Please pick one age group — mixed audiences give mixed results.
          </p>
        )}
      </div>
      <div>
        <label className="label">More about your readers (optional)</label>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className="input" />
      </div>
      <div>
        <label className="label">Length</label>
        <select value={length} onChange={(e) => setLength(e.target.value)} className="input">
          {allowed.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-2">
        <button className="btn-primary" onClick={save} disabled={!dirty || saving || !audience}>
          {saving ? "Saving…" : "Save"}
        </button>
        {msg && <span className="text-xs text-ink-soft">{msg}</span>}
      </div>
    </div>
  );
}

/** Offer Title Case ONCE. The title is never changed without the author clicking. */
export function TitleCaseHint({ bookId, suggestion }: { bookId: string; suggestion: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function send(body: unknown) {
    setBusy(true);
    await api(`/api/books/${bookId}`, body, "PATCH").catch(() => {});
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[12px] border border-gold-soft-border bg-gold-soft p-3 text-[14px] text-gold-soft-text">
      <span>
        Book titles are usually written in Title Case: <b>{suggestion}</b>
      </span>
      <button className="btn-primary btn-sm" disabled={busy} onClick={() => send({ title: suggestion })}>
        Use &quot;{suggestion}&quot;
      </button>
      <button className="btn-secondary btn-sm" disabled={busy} onClick={() => send({ settings: { titleCaseDismissed: true } })}>
        Keep my spelling
      </button>
    </div>
  );
}

/** "⋯" menu in the book header: Quick export (.docx / .md) and Delete book (with a confirmation dialog). */
export function BookMenu({ bookId, exportCost, canExport }: { bookId: string; exportCost: number; canExport: boolean }) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function exportAs(format: "docx" | "md") {
    setBusy(format);
    setError("");
    try {
      await downloadPost(`/api/books/${bookId}/export`, { format });
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function remove() {
    setOpen(false);
    if (!(await ask({ title: "Delete this book?", message: "The book, all its chapters, pictures and files are deleted. This cannot be undone.", confirmLabel: "Delete book", danger: true }))) return;
    await api(`/api/books/${bookId}`, undefined, "DELETE");
    router.push("/books");
    router.refresh();
  }

  const item = "flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 text-left text-[14px] hover:bg-surface-active disabled:opacity-50";
  return (
    <div className="relative">
      {confirmDialog}
      <button type="button" className="btn-ghost h-11 w-11 px-0" aria-label="More actions for this book" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((o) => !o)}>
        <MoreHorizontal size={20} strokeWidth={1.8} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-64 rounded-xl border border-border bg-surface p-1.5 shadow-pop">
          <p className="px-3 pt-2 pb-1 text-[12px] font-semibold tracking-[0.06em] text-text-muted uppercase">Quick export · {exportCost} cr</p>
          <button role="menuitem" className={item} disabled={!canExport || !!busy} onClick={() => exportAs("docx")}>
            Word (.docx) {busy === "docx" && <Spinner />}
          </button>
          <button role="menuitem" className={item} disabled={!canExport || !!busy} onClick={() => exportAs("md")}>
            Markdown (.md) {busy === "md" && <Spinner />}
          </button>
          {!canExport && <p className="meta px-3 pb-1">Write at least one chapter first.</p>}
          <div className="my-1 border-t border-border" />
          <button role="menuitem" className={`${item} text-danger hover:bg-danger-bg`} onClick={remove}>
            Delete book
          </button>
          {error && <div className="p-1"><ErrorNote message={error} compact /></div>}
        </div>
      )}
    </div>
  );
}

/** Visible download in the book header: the whole book as Word (same as Quick export in the "⋯" menu). */
export function QuickDownload({ bookId, cost }: { bookId: string; cost: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className="btn-secondary w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await downloadPost(`/api/books/${bookId}/export`, { format: "docx" });
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Spinner /> : <Download size={17} strokeWidth={1.8} aria-hidden />} Download book (.docx) · {cost} cr
      </button>
      <ErrorNote message={error} compact />
    </>
  );
}
