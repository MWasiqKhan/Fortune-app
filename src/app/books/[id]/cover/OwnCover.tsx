"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";
import { FileDrop } from "@/components/ui/FileDrop";

type Pic = { id: string; url: string } | null;
type Option = { id: string; label: string };
type Initial = {
  front: Pic;
  back: Pic;
  trimSize: string;
  paper: "white" | "cream";
  pageCount: number;
  pageCountFromFiles: boolean;
  backCoverText: string;
  coverColor: string;
  coverTextColor: string;
};

/**
 * "I already have a cover": upload a finished front (and optionally back) cover, and get the Kindle ebook
 * cover plus full-wrap paperback covers for Amazon KDP and IngramSpark. Free — no AI involved.
 */
export function OwnCover({ bookId, initial, trimSizes, minSpinePages }: { bookId: string; initial: Initial; trimSizes: Option[]; minSpinePages: number }) {
  const router = useRouter();
  const [front, setFront] = useState<Pic>(initial.front);
  const [back, setBack] = useState<Pic>(initial.back);
  const [trimSize, setTrimSize] = useState(initial.trimSize);
  const [paper, setPaper] = useState(initial.paper);
  const [pageCount, setPageCount] = useState(initial.pageCount);
  const [barcode, setBarcode] = useState(true);
  const [spineText, setSpineText] = useState(true);
  const [backText, setBackText] = useState(initial.backCoverText);
  const [coverColor, setCoverColor] = useState(initial.coverColor);
  const [coverTextColor, setCoverTextColor] = useState(initial.coverTextColor);
  const [busy, setBusy] = useState<"" | "front" | "back" | "build">("");
  const [error, setError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  async function upload(file: File | undefined, role: "front" | "back") {
    if (!file) return;
    setBusy(role);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("role", role);
      const res = await fetch(`/api/books/${bookId}/cover/upload`, { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { file?: { id: string; url: string }; error?: string };
      if (!res.ok || !data.file) throw new Error(data.error || "Upload failed");
      (role === "front" ? setFront : setBack)(data.file);
      setDone(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function build() {
    if (!front) return;
    setBusy("build");
    setError("");
    setWarnings([]);
    try {
      const r = await api<{ warnings: string[] }>(`/api/books/${bookId}/cover/own`, {
        frontId: front.id,
        backId: back?.id ?? "",
        pageCount,
        trimSize,
        paper,
        barcode,
        spineText,
        backCoverText: backText,
        coverColor,
        coverTextColor,
      });
      setWarnings(r.warnings);
      setDone(true);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  const thumb = (p: Pic, label: string) =>
    p ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={p.url} alt={label} className="h-48 w-auto rounded-md border border-border object-contain shadow-card" />
    ) : null;

  return (
    <div className="space-y-6">
      <section className="card space-y-4">
        <h2 className="h2">1. Upload your cover</h2>
        <p className="muted">
          Your finished front cover with the title and your name already on it (JPG or PNG, max 4 MB). For a sharp paperback use at least 300 DPI — e.g.{" "}
          1650 × 2550 px for 5.5&quot; × 8.5&quot;. Keep text about 0.25&quot; away from the edges — the edges are trimmed when printed.
        </p>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-3">
            <p className="label">Front cover *</p>
            {thumb(front, "Your front cover")}
            <FileDrop accept="image/png,image/jpeg,image/webp" disabled={!!busy} label={busy === "front" ? "Uploading…" : front ? "Replace the front cover" : "Drop your front cover here or click"} onFile={(f) => upload(f, "front")} />
          </div>
          <div className="space-y-3">
            <p className="label">Back cover (optional)</p>
            {thumb(back, "Your back cover")}
            <FileDrop accept="image/png,image/jpeg,image/webp" disabled={!!busy} label={busy === "back" ? "Uploading…" : back ? "Replace the back cover" : "Drop your back cover here or click"} onFile={(f) => upload(f, "back")} />
            {back ? (
              <button type="button" className="btn-ghost btn-sm" onClick={() => { setBack(null); setDone(false); }}>
                Don&apos;t use a back image — make the back from text
              </button>
            ) : (
              <p className="meta">No back image? We make the back from your blurb on a colour of your choice (below).</p>
            )}
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">2. Paperback details</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="oc-trim">Trim size</label>
            <select id="oc-trim" value={trimSize} onChange={(e) => setTrimSize(e.target.value)} className="input">
              {trimSizes.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="oc-paper">Paper</label>
            <select id="oc-paper" value={paper} onChange={(e) => setPaper(e.target.value as "white" | "cream")} className="input">
              <option value="white">White</option>
              <option value="cream">Cream</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="oc-pages">Page count (interior)</label>
            <input id="oc-pages" type="number" min={1} max={1200} value={pageCount} onChange={(e) => setPageCount(Number(e.target.value))} className="input" />
          </div>
        </div>
        <p className="meta">
          {initial.pageCountFromFiles
            ? "Page count taken from your formatted interior PDF."
            : "Use the exact page count of your interior PDF — the spine width depends on it. (Formatting your manuscript here fills it in automatically.)"}
        </p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={barcode} onChange={(e) => setBarcode(e.target.checked)} /> Leave a white box for the ISBN barcode on the back (KDP and IngramSpark
          print the barcode there)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={spineText} onChange={(e) => setSpineText(e.target.checked)} /> Title and author on the spine (only from {minSpinePages} pages)
        </label>
        {!back && (
          <div className="space-y-3 rounded-[12px] border border-border p-4">
            <p className="text-[14px] font-semibold text-ink">Back cover from text</p>
            <textarea value={backText} onChange={(e) => setBackText(e.target.value)} rows={5} maxLength={2500} className="input" placeholder="Your blurb — leave empty to use the one from your Marketing kit." />
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-sm">
                Background <input type="color" value={coverColor} onChange={(e) => setCoverColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                Text <input type="color" value={coverTextColor} onChange={(e) => setCoverTextColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border" />
              </label>
            </div>
            <p className="meta">The background colour is also used for the spine.</p>
          </div>
        )}
        {back && (
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-sm">
              Spine colour <input type="color" value={coverColor} onChange={(e) => setCoverColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border" />
            </label>
            <label className="flex items-center gap-2 text-sm">
              Spine text <input type="color" value={coverTextColor} onChange={(e) => setCoverTextColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-border" />
            </label>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <ErrorNote message={error} compact />
        {done && !error && <span className="text-sm text-success">Cover files ready — download them below.</span>}
        <button className="btn-primary" onClick={build} disabled={!front || !!busy || pageCount < 1}>
          {busy === "build" ? "Making your cover files…" : "Make ebook + KDP + IngramSpark covers (free)"}
        </button>
      </div>
      {warnings.length > 0 && (
        <ul className="space-y-1 rounded-[12px] border border-gold-soft-border bg-warning-bg p-4 text-[14px] text-warning">
          {warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
    </div>
  );
}
