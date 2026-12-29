"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";
import type { BookSettings } from "@/lib/book-settings";

type Initial = { title: string; subtitle: string; authorName: string; settings: BookSettings };

/** Rough print page estimate (words per page at 11pt), only for guidance. */
const WORDS_PER_PAGE: Record<string, number> = { "5x8": 230, "5.5x8.5": 270, "6x9": 320 };

export function ManuscriptForm(props: {
  bookId: string;
  words: number;
  hasFiles: boolean;
  initial: Initial;
  trimSizes: { id: string; label: string }[];
  fonts: { id: string; label: string }[];
}) {
  const router = useRouter();
  const [title, setTitle] = useState(props.initial.title);
  const [subtitle, setSubtitle] = useState(props.initial.subtitle);
  const [authorName, setAuthorName] = useState(props.initial.authorName);
  const [s, setS] = useState(props.initial.settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const set = <K extends keyof BookSettings>(k: K, v: BookSettings[K]) => {
    setS((prev) => ({ ...prev, [k]: v }));
    setSaved(false);
  };

  const perPage = (WORDS_PER_PAGE[s.trimSize] ?? 270) * Math.pow(11 / s.fontSize, 2);
  const pages = Math.ceil(props.words / perPage) + 6 + Math.ceil(props.words / 2500); // + front matter + chapter openings

  async function save() {
    setSaving(true);
    setError("");
    try {
      await api(`/api/books/${props.bookId}`, { title, subtitle, authorName, settings: s }, "PATCH");
      setSaved(true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const text = (k: keyof BookSettings, label: string, rows: number, placeholder: string, help?: string) => (
    <div>
      <label className="label">{label}</label>
      <textarea value={String(s[k])} onChange={(e) => set(k, e.target.value as never)} rows={rows} className="input" placeholder={placeholder} />
      {help && <p className="mt-1 text-xs text-ink-soft">{help}</p>}
    </div>
  );

  return (
    <div className="space-y-6">
      <section className="card space-y-4">
        <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">1</span>
          Title & author
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Book title</label>
            <input value={title} onChange={(e) => { setTitle(e.target.value); setSaved(false); }} className="input" />
          </div>
          <div>
            <label className="label">Subtitle (optional)</label>
            <input value={subtitle} onChange={(e) => { setSubtitle(e.target.value); setSaved(false); }} className="input" placeholder="Optional — the Marketing kit suggests subtitles that fit your readers" />
          </div>
          <div>
            <label className="label">Author name (as printed on the book) *</label>
            <input value={authorName} onChange={(e) => { setAuthorName(e.target.value); setSaved(false); }} className="input" placeholder="Your name or pen name" />
          </div>
          <div>
            <label className="label">Publisher / imprint (optional)</label>
            <input value={s.publisherName} onChange={(e) => set("publisherName", e.target.value)} className="input" placeholder="e.g. Fortune Press" />
          </div>
          <div>
            <label className="label">Copyright year</label>
            <input type="number" value={s.copyrightYear} onChange={(e) => set("copyrightYear", Number(e.target.value))} className="input" />
          </div>
          <div>
            <label className="label">ISBN (optional)</label>
            <input value={s.isbn} onChange={(e) => set("isbn", e.target.value)} className="input" placeholder="Leave empty — KDP gives a free one" />
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">2</span>
          Front & back pages
        </h2>
        {text("dedication", "Dedication (optional)", 2, "For my mother, who taught me to read.")}
        {text("epigraph", "Epigraph / opening quote (optional)", 2, "“Not all those who wander are lost.” — J.R.R. Tolkien")}
        {text("acknowledgements", "Acknowledgements (optional)", 3, "Thank you to…")}
        {text("aboutAuthor", "About the author (recommended)", 4, "A few sentences about you, written in third person.", "Appears at the end of the book. Readers who loved the book look for this.")}
      </section>

      <section className="card space-y-4">
        <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">3</span>
          Book format (print & ebook)
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label">Paperback size</label>
            <select value={s.trimSize} onChange={(e) => set("trimSize", e.target.value as BookSettings["trimSize"])} className="input">
              {props.trimSizes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Font</label>
            <select value={s.font} onChange={(e) => set("font", e.target.value as BookSettings["font"])} className="input">
              {props.fonts.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label">Font size</label>
            <select value={s.fontSize} onChange={(e) => set("fontSize", Number(e.target.value))} className="input">
              {[10, 10.5, 11, 11.5, 12, 13].map((n) => <option key={n} value={n}>{n} pt{n === 11 ? " (standard)" : ""}</option>)}
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.includeToc} onChange={(e) => set("includeToc", e.target.checked)} /> Include a table of contents
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label">Paper (paperback)</label>
            <select value={s.paper} onChange={(e) => set("paper", e.target.value as BookSettings["paper"])} className="input">
              <option value="white">White</option>
              <option value="cream">Cream (novels)</option>
            </select>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.runningHeaders} onChange={(e) => set("runningHeaders", e.target.checked)} /> Running headers — author name on left
          pages, book title on right pages (like a professionally printed book)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.chaptersStartRight} onChange={(e) => set("chaptersStartRight", e.target.checked)} /> Start every chapter on a right-hand page
          (traditional for printed books)
        </label>
        <p className={`rounded-[10px] p-3 text-[14px] ${pages < 24 ? "bg-danger-bg text-danger" : "bg-info-bg text-info"}`}>
          Estimated paperback length: <b>≈ {pages} pages</b>.
          {pages < 24 && " Amazon KDP paperbacks need at least 24 pages — write more chapters or choose a smaller size / bigger font. (Ebooks have no minimum.)"}
        </p>
      </section>

      <div className="sticky bottom-3 flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-line bg-white/95 p-3 shadow-sm backdrop-blur">
        <ErrorNote message={error} compact />
        {saved && <span className="text-sm text-success">Saved</span>}
        {saved && <a href="#downloads" className="btn-outline">{props.hasFiles ? "Next: rebuild & download ↓" : "Next: build & download ↓"}</a>}
        <button className="btn-primary" onClick={save} disabled={saving || !authorName.trim()}>
          {saving ? "Saving…" : "Save manuscript (free)"}
        </button>
      </div>
    </div>
  );
}
