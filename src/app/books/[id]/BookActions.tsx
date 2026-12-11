"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ErrorNote } from "@/components/ErrorNote";
import { api, downloadPost } from "@/lib/client";
import { useConfirm } from "@/components/ConfirmDialog";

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
        <button className={hasChapters ? "btn-outline" : "btn-gold"} onClick={run} disabled={loading}>
          {loading ? "Writing outline…" : `${hasChapters ? "New outline" : "Generate outline"} · ${cost} cr`}
        </button>
      </div>
      <ErrorNote message={error} compact />
    </div>
  );
}

export function ExportButtons({ bookId, disabled }: { bookId: string; disabled: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function run(format: "docx" | "md") {
    setLoading(format);
    setError("");
    try {
      await downloadPost(`/api/books/${bookId}/export`, { format });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-outline" disabled={disabled || !!loading} onClick={() => run("docx")}>
          {loading === "docx" ? "…" : "Word (.docx)"}
        </button>
        <button className="btn-outline" disabled={disabled || !!loading} onClick={() => run("md")}>
          {loading === "md" ? "…" : "Markdown (.md)"}
        </button>
      </div>
      {disabled && <p className="mt-2 text-xs text-ink-soft">Write at least one chapter first.</p>}
      <div className="mt-2"><ErrorNote message={error} compact /></div>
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
      setMsg("Saved ✓");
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
          <p className="mt-1 text-xs text-red-700">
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
        <button className="btn-primary py-2" onClick={save} disabled={!dirty || saving || !audience}>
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
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-gold-soft p-3 text-sm">
      <span>
        Book titles are usually written in Title Case: <b>{suggestion}</b>
      </span>
      <button className="btn-primary py-1.5" disabled={busy} onClick={() => send({ title: suggestion })}>
        Use &quot;{suggestion}&quot;
      </button>
      <button className="btn-outline py-1.5" disabled={busy} onClick={() => send({ settings: { titleCaseDismissed: true } })}>
        Keep my spelling
      </button>
    </div>
  );
}

export function DeleteBookButton({ bookId }: { bookId: string }) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  return (
    <>
    {confirmDialog}
    <button
      className="btn-danger w-full"
      onClick={async () => {
        if (!(await ask({ title: "Delete this book?", message: "The book, all its chapters, pictures and files are deleted. This cannot be undone.", confirmLabel: "Delete book", danger: true }))) return;
        await api(`/api/books/${bookId}`, undefined, "DELETE");
        router.push("/books");
        router.refresh();
      }}
    >
      Delete book
    </button>
    </>
  );
}
