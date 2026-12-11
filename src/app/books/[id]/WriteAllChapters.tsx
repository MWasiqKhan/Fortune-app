"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm } from "@/components/ConfirmDialog";

const ERROR_MARKER = "[[FP_ERROR]]";

type Ch = { id: string; number: number; title: string };
type Status = "waiting" | "writing" | "done" | "failed" | "skipped";

/**
 * Writes every unwritten chapter in order, one after another. Each chapter is its own job
 * (charged and, on failure, refunded on its own). "Stop" finishes the chapter being written
 * — it is already paid for and is saved — and then stops.
 */
export function WriteAllChapters({
  chapters,
  costPerChapter,
  unit = { one: "chapter", many: "chapters" },
}: {
  chapters: Ch[];
  costPerChapter: number;
  /** "page"/"pages" for picture books */
  unit?: { one: string; many: string };
}) {
  const router = useRouter();
  const [confirmDialog, ask] = useConfirm();
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [queue, setQueue] = useState<Ch[]>([]); // the chapters of the current run (the page refreshes as they get written)
  const [running, setRunning] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stopRef = useRef(false);
  const total = chapters.length * costPerChapter;

  async function writeOne(ch: Ch) {
    const res = await fetch(`/api/chapters/${ch.id}/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    if (!res.ok || !res.body) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error || "Writing failed");
    }
    // Read the stream to the end — the chapter is saved on the server when it finishes.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    const at = text.indexOf(ERROR_MARKER);
    if (at >= 0) throw new Error(text.slice(at + ERROR_MARKER.length).trim());
  }

  async function run() {
    if (!(await ask({ title: `Write ${chapters.length} ${chapters.length === 1 ? unit.one : unit.many}?`, message: `This costs ${total} credits (${costPerChapter} each, charged ${unit.one} by ${unit.one}). Keep this page open — each ${unit.one} takes about 1–2 minutes. You can stop at any time.`, confirmLabel: `Write all · ${total} cr` }))) return;
    stopRef.current = false;
    setStopping(false);
    setRunning(true);
    setErrors({});
    setQueue(chapters);
    setStatus(Object.fromEntries(chapters.map((c) => [c.id, "waiting" as Status])));
    for (const ch of chapters) {
      if (stopRef.current) {
        setStatus((s) => ({ ...s, [ch.id]: "skipped" }));
        continue;
      }
      setStatus((s) => ({ ...s, [ch.id]: "writing" }));
      try {
        await writeOne(ch);
        setStatus((s) => ({ ...s, [ch.id]: "done" }));
      } catch (e) {
        setStatus((s) => ({ ...s, [ch.id]: "failed" }));
        setErrors((x) => ({ ...x, [ch.id]: (e as Error).message }));
        // Out of credits or daily limit: the next chapters would fail the same way
        if (/credits|limit/i.test((e as Error).message)) stopRef.current = true;
      }
      router.refresh();
    }
    setRunning(false);
    setStopping(false);
  }

  if (chapters.length === 0 && queue.length === 0) return null;
  const started = Object.keys(status).length > 0;
  const icon: Record<Status, string> = { waiting: "⏳ waiting", writing: "✍ writing…", done: "✓ done", failed: "✗ failed", skipped: "— stopped" };

  return (
    <div className="mt-4 rounded-xl border border-gold/40 bg-gold-soft/30 p-3">
      {confirmDialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {running || chapters.length === 0 ? <b>Writing all {unit.many}</b> : <><b>{chapters.length}</b> {chapters.length === 1 ? unit.one : unit.many} not written yet · {total} credits in total</>}
        </p>
        {chapters.length === 0 && !running ? (
          <span className="text-sm text-green-800">All {unit.many} written ✓</span>
        ) : running ? (
          <button
            className="btn-danger py-1.5"
            disabled={stopping}
            onClick={() => {
              stopRef.current = true;
              setStopping(true);
            }}
          >
            {stopping ? `Stopping after this ${unit.one}…` : "■ Stop"}
          </button>
        ) : (
          <button className="btn-gold py-1.5" onClick={run}>
            ✨ Write all {unit.many} · {total} cr
          </button>
        )}
      </div>
      {started && (
        <ul className="mt-3 space-y-1 text-sm">
          {queue.map((c) => (
            <li key={c.id}>
              <span
                className={`inline-block w-24 ${status[c.id] === "done" ? "text-green-700" : status[c.id] === "failed" ? "text-red-700" : status[c.id] === "writing" ? "font-semibold" : "text-ink-soft"}`}
              >
                {icon[status[c.id] ?? "waiting"]}
              </span>
              {c.number}. {c.title}
              {errors[c.id] && <span className="block pl-24 text-xs text-red-700">{errors[c.id]}</span>}
            </li>
          ))}
        </ul>
      )}
      {running && <p className="mt-2 text-xs text-ink-soft">Keep this page open. Each {unit.one} is charged on its own; a failed {unit.one} is refunded.</p>}
    </div>
  );
}
