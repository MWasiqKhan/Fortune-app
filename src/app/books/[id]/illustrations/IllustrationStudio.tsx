"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";

type Option = { id: string; label: string };
type Character = { id: string; name: string; description: string; refUrl: string | null };
type Version = { id: string; url: string; quality: string; createdAt: string };
type Scene = {
  id: string;
  title: string;
  description: string;
  chapterId: string | null;
  characterIds: string[];
  placement: string;
  currentFileId: string | null;
  versions: Version[];
};
type Costs = { character: number; draft: number; final: number; scenes: number };

const fileUrl = (id: string, download = false) => `/api/files/${id}${download ? "?download=1" : ""}`;

/** Two clicks instead of a browser confirm(): "Delete" → "Sure? Delete". */
function ConfirmButton({ label, confirmLabel, onConfirm, disabled }: { label: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="flex items-center gap-1">
      <button className="btn-danger px-2 py-1 text-xs" disabled={disabled} onClick={onConfirm}>{confirmLabel}</button>
      <button className="btn-outline px-2 py-1 text-xs" onClick={() => setArmed(false)}>Cancel</button>
    </span>
  ) : (
    <button className="text-xs text-danger underline" disabled={disabled} onClick={() => setArmed(true)}>{label}</button>
  );
}

export function IllustrationStudio(props: {
  bookId: string;
  style: string | null;
  styles: Option[];
  placements: Option[];
  chapters: (Option & { written: boolean })[];
  cast: Character[];
  bibleNames: string[];
  scenes: Scene[];
  costs: Costs;
}) {
  const router = useRouter();
  const [style, setStyle] = useState(props.style ?? props.styles[0].id);
  const [busy, setBusy] = useState<string | null>(null); // what is working right now
  const [error, setError] = useState<{ where: string; message: string } | null>(null);
  const [newName, setNewName] = useState("");

  async function run(where: string, fn: () => Promise<unknown>) {
    setBusy(where);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setError({ where, message: (e as Error).message });
    } finally {
      setBusy(null);
    }
  }
  const errorFor = (where: string) => (error?.where === where ? <ErrorNote message={error.message} /> : null);
  const styleSaved = style === (props.style ?? "");

  return (
    <div className="space-y-6">
      {/* 1. Style */}
      <section className="card space-y-3">
        <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">1</span>
          Art style for the whole book
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Art style">
          {props.styles.map((s) => (
            <button
              key={s.id}
              role="radio"
              aria-checked={style === s.id}
              onClick={() => setStyle(s.id)}
              className={`flex min-h-14 items-center gap-3 rounded-[14px] border p-3 text-left text-[15px] font-semibold text-ink transition-colors ${style === s.id ? "border-gold-soft-border bg-gold-soft" : "border-border bg-surface hover:bg-surface-soft"}`}
            >
              <span aria-hidden className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${style === s.id ? "border-ink" : "border-border-strong"}`}>
                {style === s.id && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}
              </span>
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn-primary" disabled={styleSaved || busy !== null} onClick={() => run("style", () => api(`/api/books/${props.bookId}`, { illustrationStyle: style }, "PATCH"))}>
            {props.style ? "Save style" : "Use this style"}
          </button>
          {props.style && !styleSaved && props.scenes.some((s) => s.currentFileId) && (
            <span className="text-[13px] text-text-muted">New pictures will use the new style; redo older ones so the book looks the same.</span>
          )}
          {!props.style && <span className="text-[13px] text-text-muted">Choose once — every picture of this book uses it.</span>}
        </div>
        {errorFor("style")}
      </section>

      {/* 2. Characters */}
      <section className="card space-y-3">
        <div>
          <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">2</span>
          Main characters
        </h2>
          <p className="muted">
            Each main character gets a fixed look (written description) and a reference picture. They are used in every scene, so the character always
            looks the same. Reference picture: {props.costs.character} credits, or upload your own for free.
          </p>
        </div>
        {(
          <div className="flex flex-wrap items-center gap-2">
            {props.bibleNames.slice(0, 12).map((n) => (
              <button key={n} className="btn-outline px-3 py-1.5 text-sm" disabled={busy !== null} onClick={() => run("cast", () => api(`/api/books/${props.bookId}/illustrations`, { action: "addCharacter", name: n }))}>
                + {n}
              </button>
            ))}
            <input value={newName} onChange={(e) => setNewName(e.target.value)} className="input w-48 py-1.5" placeholder="Other character name" />
            <button
              className="btn-outline px-3 py-1.5 text-sm"
              disabled={!newName.trim() || busy !== null}
              onClick={() =>
                run("cast", async () => {
                  await api(`/api/books/${props.bookId}/illustrations`, { action: "addCharacter", name: newName.trim() });
                  setNewName("");
                })
              }
            >
              {busy === "cast" ? "Adding… (writing the look)" : "+ Add"}
            </button>
          </div>
        )}
        {errorFor("cast")}
        <div className="grid gap-3 md:grid-cols-2">
          {props.cast.map((c) => (
            <CharacterCard key={c.id} c={c} cost={props.costs.character} busy={busy} run={run} errorFor={errorFor} />
          ))}
        </div>
        {props.cast.length === 0 && <p className="text-sm text-ink-soft">No characters yet. Add the main characters from your Story Bible above.</p>}
      </section>

      {/* 3. Scenes */}
      <section className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
          <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">3</span>
          Pictures
        </h2>
            <p className="muted">
              One picture per chapter (add more for picture books). Draft {props.costs.draft} credits · Final quality {props.costs.final} credits. Every
              version is kept.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-primary"
              disabled={busy !== null || !props.chapters.some((c) => c.written)}
              onClick={() => run("suggest", () => api(`/api/books/${props.bookId}/illustrations`, { action: "suggestScenes" }))}
            >
              {busy === "suggest" ? "Reading your chapters…" : `Suggest a scene per chapter · ${props.costs.scenes} cr`}
            </button>
            <button className="btn-secondary" disabled={busy !== null} onClick={() => run("suggest", () => api(`/api/books/${props.bookId}/illustrations`, { action: "addScene" }))}>
              + Add picture
            </button>
          </div>
        </div>
        {errorFor("suggest")}
        {!props.style && <p className="rounded-lg bg-gold-soft p-2 text-sm">Choose and save the art style (step 1) before making pictures.</p>}
        <div className="space-y-4">
          {props.scenes.map((s) => (
            <SceneCard key={s.id} s={s} props={props} busy={busy} run={run} errorFor={errorFor} />
          ))}
        </div>
      </section>
    </div>
  );
}

type RunFn = (where: string, fn: () => Promise<unknown>) => Promise<void>;

function CharacterCard({ c, cost, busy, run, errorFor }: { c: Character; cost: number; busy: string | null; run: RunFn; errorFor: (w: string) => React.ReactNode }) {
  const [name, setName] = useState(c.name);
  const [description, setDescription] = useState(c.description);
  const dirty = name !== c.name || description !== c.description;
  const key = `char-${c.id}`;
  return (
    <div className="flex gap-3 rounded-[14px] border border-border p-4">
      <div className="w-28 shrink-0">
        {c.refUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.refUrl} alt={c.name} className="aspect-square w-full rounded-lg border border-line object-cover" />
        ) : (
          <div className="grid aspect-square w-full place-items-center rounded-[10px] bg-surface-soft text-center text-[13px] text-text-muted">No reference yet</div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className="input py-1.5 font-semibold" />
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="input text-sm" placeholder="How they look: age, hair, eyes, clothes, colours…" />
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button className="btn-primary px-3 py-1.5 text-xs" disabled={busy !== null} onClick={() => run(key, () => api(`/api/illustrations/characters/${c.id}`, { name, description }, "PATCH"))}>
              Save look
            </button>
          )}
          <button className="btn-outline px-3 py-1.5 text-xs" disabled={busy !== null || dirty || !description.trim()} onClick={() => run(key, () => api(`/api/illustrations/characters/${c.id}`, {}))}>
            {busy === key ? "Drawing… up to a minute" : `${c.refUrl ? "Redo" : "Make"} reference · ${cost} cr`}
          </button>
          <label className="btn-outline cursor-pointer px-3 py-1.5 text-xs">
            Upload my own
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              disabled={busy !== null}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const form = new FormData();
                form.set("file", file);
                run(key, async () => {
                  const res = await fetch(`/api/illustrations/characters/${c.id}`, { method: "POST", body: form });
                  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "Upload failed");
                });
              }}
            />
          </label>
          <ConfirmButton label="Remove" confirmLabel="Remove character" disabled={busy !== null} onConfirm={() => run(key, () => api(`/api/illustrations/characters/${c.id}`, undefined, "DELETE"))} />
        </div>
        {errorFor(key)}
      </div>
    </div>
  );
}

function SceneCard({
  s,
  props,
  busy,
  run,
  errorFor,
}: {
  s: Scene;
  props: Parameters<typeof IllustrationStudio>[0];
  busy: string | null;
  run: RunFn;
  errorFor: (w: string) => React.ReactNode;
}) {
  const [title, setTitle] = useState(s.title);
  const [description, setDescription] = useState(s.description);
  const [chapterId, setChapterId] = useState(s.chapterId ?? "");
  const [placement, setPlacement] = useState(s.placement);
  const [characterIds, setCharacterIds] = useState(s.characterIds);
  const dirty =
    title !== s.title ||
    description !== s.description ||
    chapterId !== (s.chapterId ?? "") ||
    placement !== s.placement ||
    characterIds.join() !== s.characterIds.join();
  const key = `scene-${s.id}`;
  const save = () => api(`/api/illustrations/${s.id}`, { title, description, chapterId: chapterId || null, placement, characterIds }, "PATCH");
  const generate = (quality: "draft" | "final") =>
    run(key, async () => {
      if (dirty) await save();
      await api(`/api/illustrations/${s.id}`, { quality });
    });

  return (
    <div className="grid gap-4 rounded-[14px] border border-border p-4 md:grid-cols-[220px_1fr]">
      <div className="space-y-2">
        {s.currentFileId ? (
          <a href={fileUrl(s.currentFileId)} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={fileUrl(s.currentFileId)} alt={s.title} className="w-full rounded-lg border border-line" />
          </a>
        ) : (
          <div className="grid aspect-[2/3] w-full place-items-center rounded-[10px] bg-surface-soft p-3 text-center text-[13px] text-text-muted">
            {busy === key ? "Designing… this can take up to a minute" : "No picture yet"}
          </div>
        )}
        {s.versions.length > 1 && (
          <div>
            <p className="text-[13px] text-text-muted">Versions — click to use one:</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {s.versions.map((v) => (
                <button
                  key={v.id}
                  title={`${v.quality} · ${new Date(v.createdAt).toLocaleString()}`}
                  disabled={busy !== null || v.id === s.currentFileId}
                  onClick={() => run(key, () => api(`/api/illustrations/${s.id}`, { currentFileId: v.id }, "PATCH"))}
                  className={`overflow-hidden rounded border-2 ${v.id === s.currentFileId ? "border-gold" : "border-line"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={v.url} alt="" className="h-12 w-12 object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}
        {s.currentFileId && (
          <div className="flex flex-wrap gap-2">
            <a href={fileUrl(s.currentFileId, true)} className="btn-outline px-2 py-1 text-xs">⬇ Download</a>
            <button
              className="btn-outline px-2 py-1 text-xs"
              disabled={busy !== null}
              onClick={() =>
                run(key, async () => {
                  const { url } = await api<{ url: string }>(`/api/illustrations/${s.id}/print`);
                  window.location.href = url;
                })
              }
            >
              ⬇ 300 DPI PNG (print)
            </button>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="input py-1.5 font-semibold" placeholder="Picture title" />
        <div className="grid gap-2 sm:grid-cols-2">
          <select value={chapterId} onChange={(e) => setChapterId(e.target.value)} className="input py-1.5 text-sm">
            <option value="">— No chapter (not placed) —</option>
            {props.chapters.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
          <select value={placement} onChange={(e) => setPlacement(e.target.value)} className="input py-1.5 text-sm">
            {props.placements.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          className="input text-sm"
          placeholder="What the picture shows: who is where, doing what, time of day, mood…"
        />
        {props.cast.length > 0 && (
          <div className="flex flex-wrap gap-3 text-sm">
            <span className="text-ink-soft">In this picture:</span>
            {props.cast.map((c) => (
              <label key={c.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={characterIds.includes(c.id)}
                  onChange={(e) => setCharacterIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((x) => x !== c.id)))}
                />
                {c.name}
                {!c.refUrl && <span className="text-[13px] text-text-muted">(no reference)</span>}
              </label>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {dirty && (
            <button className="btn-primary px-3 py-1.5 text-sm" disabled={busy !== null} onClick={() => run(key, save)}>
              Save (free)
            </button>
          )}
          <button className="btn-outline px-3 py-1.5 text-sm" disabled={busy !== null || !description.trim() || !props.style} onClick={() => generate("draft")}>
            {s.currentFileId ? "Redo" : "Make"} draft · {props.costs.draft} cr
          </button>
          <button className="btn-gold px-3 py-1.5 text-sm" disabled={busy !== null || !description.trim() || !props.style} onClick={() => generate("final")}>
            {busy === key ? "Designing… up to a minute" : `${s.currentFileId ? "Redo" : "Make"} final · ${props.costs.final} cr`}
          </button>
          <ConfirmButton label="Delete picture" confirmLabel="Delete with all versions" disabled={busy !== null} onConfirm={() => run(key, () => api(`/api/illustrations/${s.id}`, undefined, "DELETE"))} />
        </div>
        {errorFor(key)}
      </div>
    </div>
  );
}
