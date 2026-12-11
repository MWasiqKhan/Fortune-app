"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { ErrorNote } from "@/components/ErrorNote";
import type { StoryBible, StoryCharacter, StoryPlace } from "@/lib/story-bible";
import type { ContinuityReport } from "@/lib/services/continuity";
import { fmtDate } from "@/lib/format";
import { useConfirm } from "@/components/ConfirmDialog";

const EMPTY: StoryBible = { characters: [], places: [], facts: [], tone: "", pointOfView: "" };
const newCharacter = (): StoryCharacter => ({ name: "", role: "", age: "", facts: "", relationships: "" });
const newPlace = (): StoryPlace => ({ name: "", description: "" });

function AIBadge({ onKeep, onRemove }: { onKeep: () => void; onRemove: () => void }) {
  return (
    <span className="flex items-center gap-1">
      <span className="badge-warning" title="Found by the AI in a chapter — please check it">Added by AI</span>
      <button className="btn-secondary btn-sm" onClick={onKeep}>Keep</button>
      <button className="btn-ghost btn-sm" onClick={onRemove}>Remove</button>
    </span>
  );
}

/** Editable Story Bible: the names and facts every chapter must follow. */
export function StoryBibleEditor(props: { bookId: string; bible: StoryBible | null; writtenChapters: number; buildCost: number }) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [bible, setBible] = useState<StoryBible | null>(props.bible);
  const [savedJson, setSavedJson] = useState(JSON.stringify(props.bible));
  const [busy, setBusy] = useState<"" | "save" | "build">("");
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const dirty = JSON.stringify(bible) !== savedJson;
  const review = bible ? [...bible.characters, ...bible.places].filter((x) => x.addedByAI).length : 0;

  const update = (fn: (b: StoryBible) => StoryBible) => {
    setBible((b) => fn(b ?? EMPTY));
    setMsg("");
  };
  const setChar = (i: number, patch: Partial<StoryCharacter>) =>
    update((b) => ({ ...b, characters: b.characters.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));
  const setPlace = (i: number, patch: Partial<StoryPlace>) => update((b) => ({ ...b, places: b.places.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  async function save() {
    if (!bible) return;
    setBusy("save");
    setError("");
    const clean: StoryBible = {
      ...bible,
      characters: bible.characters.filter((c) => c.name.trim()),
      places: bible.places.filter((p) => p.name.trim()),
      facts: bible.facts.map((f) => f.trim()).filter(Boolean),
    };
    try {
      await api(`/api/books/${props.bookId}`, { storyBible: clean }, "PATCH");
      setBible(clean);
      setSavedJson(JSON.stringify(clean));
      setMsg("Saved ✓ — new chapters will use these names.");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function build() {
    if (bible && !(await ask({ title: "Rebuild the Story Bible?", message: "The current Story Bible is replaced with one built from your chapters.", confirmLabel: `Rebuild · ${props.buildCost} cr` }))) return;
    setBusy("build");
    setError("");
    try {
      const { storyBible } = await api<{ storyBible: StoryBible }>(`/api/books/${props.bookId}/story-bible`);
      setBible(storyBible);
      setSavedJson(JSON.stringify(storyBible));
      setMsg("Story Bible built ✓ — please check the names.");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="card" id="story-bible">
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-[20px] font-semibold">Story Bible</h2>
          <p className="muted">
            Fixed names and facts every chapter follows. Fix a name here and new chapters use it.
            {review > 0 && <b className="text-ink"> {review} new name{review === 1 ? "" : "s"} to review.</b>}
          </p>
        </div>
        {props.writtenChapters > 0 && (
          <button className="btn-secondary btn-sm" onClick={build} disabled={busy !== ""}>
            {busy === "build" ? "Reading your chapters…" : `Build from my chapters · ${props.buildCost} cr`}
          </button>
        )}
      </div>

      {!bible ? (
        <div className="mt-4 rounded-[12px] bg-surface-soft p-4 text-[14px]">
          <p>
            This book has no Story Bible yet. It is created automatically with a new outline
            {props.writtenChapters > 0 ? ", or build it from the chapters you already wrote (button above)" : ""}.
          </p>
          <button className="btn-secondary btn-sm mt-3" onClick={() => setBible({ ...EMPTY, characters: [newCharacter()], places: [newPlace()] })}>
            Fill it in myself
          </button>
        </div>
      ) : (
        <>
        {bible.characters.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2" aria-label="Characters">
            {bible.characters.map((c, i) => (
              <li key={i} className={`rounded-full border px-3 py-1 text-[13px] ${c.addedByAI ? "border-gold-soft-border bg-gold-soft" : "border-border bg-surface-soft"}`}>
                <b className="font-semibold text-ink">{c.name || "Unnamed"}</b>
                {c.role && <span className="text-text-muted"> · {c.role.length > 40 ? `${c.role.slice(0, 40)}…` : c.role}</span>}
              </li>
            ))}
          </ul>
        )}
        {bible.places.length > 0 && (
          <p className="mt-2 text-[13px] text-text-muted">
            <span className="font-semibold text-text">Places:</span> {bible.places.map((p) => p.name).join(" · ")}
          </p>
        )}
        <details className="mt-3" open={review > 0 || bible.characters.length === 0}>
          <summary className="btn-secondary btn-sm cursor-pointer list-none">
            Edit · {bible.characters.length} characters, {bible.places.length} places, {bible.facts.length} facts
          </summary>
          <div className="mt-4 space-y-5">
            <div>
              <h3 className="mb-2 text-sm font-semibold">Characters</h3>
              <div className="space-y-3">
                {bible.characters.map((c, i) => (
                  <div key={i} className={`rounded-[12px] border p-3 ${c.addedByAI ? "border-gold-soft-border bg-gold-soft/40" : "border-border"}`}>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <input value={c.name} onChange={(e) => setChar(i, { name: e.target.value })} className="input font-semibold" placeholder="Full name" />
                      <input value={c.role} onChange={(e) => setChar(i, { role: e.target.value })} className="input" placeholder="Role (e.g. grandmother)" />
                      <input value={c.age} onChange={(e) => setChar(i, { age: e.target.value })} className="input" placeholder="Age" />
                    </div>
                    <textarea value={c.facts} onChange={(e) => setChar(i, { facts: e.target.value })} rows={2} className="input mt-2" placeholder="Key facts, nickname, looks…" />
                    <input value={c.relationships} onChange={(e) => setChar(i, { relationships: e.target.value })} className="input mt-2" placeholder="Relationships" />
                    <div className="mt-2 flex justify-end gap-2">
                      {c.addedByAI ? (
                        <AIBadge onKeep={() => setChar(i, { addedByAI: false })} onRemove={() => update((b) => ({ ...b, characters: b.characters.filter((_, j) => j !== i) }))} />
                      ) : (
                        <button className="text-xs text-danger underline" onClick={() => update((b) => ({ ...b, characters: b.characters.filter((_, j) => j !== i) }))}>
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <button className="btn-secondary btn-sm mt-2" onClick={() => update((b) => ({ ...b, characters: [...b.characters, newCharacter()] }))}>
                Add character
              </button>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold">Places</h3>
              <div className="space-y-2">
                {bible.places.map((p, i) => (
                  <div key={i} className={`flex flex-col gap-2 rounded-[12px] border p-3 sm:flex-row ${p.addedByAI ? "border-gold-soft-border bg-gold-soft/40" : "border-border"}`}>
                    <input value={p.name} onChange={(e) => setPlace(i, { name: e.target.value })} className="input font-semibold sm:w-56" placeholder="Name (e.g. Willow Cove)" />
                    <input value={p.description} onChange={(e) => setPlace(i, { description: e.target.value })} className="input flex-1" placeholder="Description" />
                    {p.addedByAI ? (
                      <AIBadge onKeep={() => setPlace(i, { addedByAI: false })} onRemove={() => update((b) => ({ ...b, places: b.places.filter((_, j) => j !== i) }))} />
                    ) : (
                      <button className="text-xs text-danger underline" onClick={() => update((b) => ({ ...b, places: b.places.filter((_, j) => j !== i) }))}>
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button className="btn-secondary btn-sm mt-2" onClick={() => update((b) => ({ ...b, places: [...b.places, newPlace()] }))}>
                Add place
              </button>
            </div>

            <div>
              <label className="label">Key facts & timeline (one per line)</label>
              <textarea
                value={bible.facts.join("\n")}
                onChange={(e) => update((b) => ({ ...b, facts: e.target.value.split("\n") }))}
                rows={4}
                className="input"
                placeholder="e.g. Grandmother's diary is called 'Margaret's Journal'"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Tone</label>
                <input value={bible.tone} onChange={(e) => update((b) => ({ ...b, tone: e.target.value }))} className="input" />
              </div>
              <div>
                <label className="label">Point of view</label>
                <input value={bible.pointOfView} onChange={(e) => update((b) => ({ ...b, pointOfView: e.target.value }))} className="input" placeholder="e.g. third person, past tense" />
              </div>
            </div>
          </div>
        </details>
        </>
      )}

      {bible && (
        <div className="mt-4 flex items-center gap-3">
          <button className="btn-primary" onClick={save} disabled={!dirty || busy !== ""}>
            {busy === "save" ? "Saving…" : "Save Story Bible (free)"}
          </button>
          {dirty && <span className="text-xs text-ink-soft">Unsaved changes</span>}
          {msg && !dirty && <span className="text-xs text-success">{msg}</span>}
        </div>
      )}
      <div className="mt-2">
        <ErrorNote message={error} />
      </div>
    </section>
  );
}

const noopSubscribe = () => () => {};

const TYPE_LABEL: Record<string, string> = {
  name: "Name changed",
  place: "Place changed",
  contradiction: "Contradiction",
  repeat: "Repeated text",
  ending: "Ends like the book is over",
};

/** "Check continuity" button + the latest report, each problem linking to its chapter. */
export function ContinuityPanel(props: { bookId: string; report: ContinuityReport | null; cost: number; writtenChapters: number; hasBible: boolean }) {
  const router = useRouter();
  const [report, setReport] = useState(props.report);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // "Ignore" hides an issue in this browser only (the report itself is not changed)
  const ignoreKey = `fp-ignored-${props.bookId}-${report?.checkedAt ?? ""}`;
  const stored = useSyncExternalStore(
    noopSubscribe,
    () => {
      try {
        return localStorage.getItem(ignoreKey) ?? "[]";
      } catch {
        return "[]";
      }
    },
    () => "[]",
  );
  const [justIgnored, setJustIgnored] = useState<number[]>([]);
  const ignored = [...(JSON.parse(stored) as number[]), ...justIgnored];
  function ignore(i: number) {
    const next = [...ignored, i];
    setJustIgnored((j) => [...j, i]);
    try {
      localStorage.setItem(ignoreKey, JSON.stringify(next));
    } catch {
      // storage blocked — only hidden until the page reloads
    }
  }

  async function run() {
    setLoading(true);
    setError("");
    try {
      setReport((await api<{ report: ContinuityReport }>(`/api/books/${props.bookId}/continuity`)).report);
      setJustIgnored([]);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  const open = report ? report.issues.map((it, i) => ({ it, i })).filter(({ i }) => !ignored.includes(i)) : [];

  return (
    <section className="card" id="continuity">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-[20px] font-semibold">Continuity check</h2>
          {report && open.length > 0 && <p className="text-[14px] font-semibold text-danger">{open.length} to review</p>}
          <p className="muted">Reads every chapter against the Story Bible: changed names and places, repeated openings or endings, contradictions, middle chapters that end like the book is over.</p>
        </div>
        <button className="btn-secondary btn-sm" onClick={run} disabled={loading || props.writtenChapters === 0}>
          {loading ? `Checking ${props.writtenChapters} chapters… (~1 min)` : `Check continuity · ${props.cost} cr`}
        </button>
      </div>
      {!props.hasBible && <p className="meta mt-2">Tip: build the Story Bible first — the check is much better with it.</p>}
      <div className="mt-2">
        <ErrorNote message={error} />
      </div>
      {report && (
        <div className="mt-3">
          <p className="meta">
            Checked {fmtDate(report.checkedAt)}
            {report.notChecked.length > 0 && ` · chapters ${report.notChecked.join(", ")} could not be checked (service busy) — run it again later`}
          </p>
          {open.length === 0 ? (
            <p className="mt-2 rounded-[10px] bg-success-bg p-3 text-[14px] text-success">{report.issues.length ? "All issues reviewed." : "No continuity problems found."}</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {open.map(({ it, i }) => (
                <li key={i} className="rounded-[12px] border border-border p-3 text-[14px]">
                  <p className="text-[12px] font-semibold tracking-[0.06em] text-danger uppercase">{TYPE_LABEL[it.type] ?? it.type}</p>
                  <p className="mt-0.5 font-semibold text-ink">
                    Chapter {it.chapterNumber}: {it.chapterTitle}
                  </p>
                  <p className="mt-1 text-text">{it.problem}</p>
                  {it.quote && <p className="meta mt-1 italic">&quot;{it.quote}&quot;</p>}
                  {it.fix && <p className="mt-1 text-[13px] text-info">Suggestion: {it.fix}</p>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Link href={`/books/${props.bookId}/chapters/${it.chapterId}`} className="btn-secondary btn-sm">
                      Open chapter
                    </Link>
                    <button type="button" className="btn-ghost btn-sm" onClick={() => ignore(i)}>
                      Ignore
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
