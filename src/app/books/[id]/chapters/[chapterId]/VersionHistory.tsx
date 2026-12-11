"use client";

import { useState } from "react";
import { api } from "@/lib/client";
import { fmtDate } from "@/lib/format";
import { useConfirm } from "@/components/ConfirmDialog";
import { ChevronDown, History } from "lucide-react";

type Version = { id: string; title: string; content: string; reason: string; createdAt: string };

const REASONS: Record<string, string> = {
  regenerate: "before regenerating",
  edit: "before applying an AI edit",
  manual: "before a manual save",
  restore: "before restoring another version",
};
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

/** "Version history → Restore" for one chapter. The last 10 older texts are kept. */
export function VersionHistory({ chapterId, disabled, onRestored }: { chapterId: string; disabled: boolean; onRestored: (content: string) => void }) {
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDialog, ask] = useConfirm();
  const [error, setError] = useState("");

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    setError("");
    try {
      setVersions((await api<{ versions: Version[] }>(`/api/chapters/${chapterId}/versions`, undefined, "GET")).versions);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function restore(v: Version) {
    if (!(await ask({ title: `Restore the version from ${fmtDate(v.createdAt)}?`, message: "Your current text is kept in the history too.", confirmLabel: "Restore" }))) return;
    setBusy(true);
    setError("");
    try {
      const { chapter } = await api<{ chapter: { content: string } }>(`/api/chapters/${chapterId}/versions/${v.id}`);
      onRestored(chapter.content);
      setOpen(false);
      setVersions(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      {confirmDialog}
      <button className="flex min-h-11 w-full items-center justify-between gap-2 text-left" onClick={toggle} disabled={disabled} aria-expanded={open}>
        <span className="flex items-center gap-2 font-serif text-[18px] font-semibold text-ink">
          <History size={18} strokeWidth={1.8} aria-hidden /> Version history
        </span>
        <ChevronDown size={18} strokeWidth={1.8} className={`text-text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {open && (
        <div className="mt-3 space-y-2">
          {error && <p className="text-sm text-danger">{error}</p>}
          {!versions && !error && <p className="muted">Loading…</p>}
          {versions?.length === 0 && <p className="muted">No older versions yet. A version is saved every time you regenerate, apply an edit or save.</p>}
          {versions?.map((v) => (
            <div key={v.id} className="rounded-[12px] border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[14px]">
                  <b className="text-ink">{fmtDate(v.createdAt)}</b>
                  <span className="meta block">
                    {REASONS[v.reason] ?? v.reason} · {words(v.content).toLocaleString()} words
                  </span>
                </p>
                <div className="flex gap-2">
                  <button className="btn-secondary btn-sm" onClick={() => setPreview(preview === v.id ? null : v.id)}>
                    {preview === v.id ? "Hide" : "Preview"}
                  </button>
                  <button className="btn-primary btn-sm" onClick={() => restore(v)} disabled={busy}>
                    Restore
                  </button>
                </div>
              </div>
              {preview === v.id && <div className="mt-2 max-h-80 overflow-y-auto font-serif text-[15px] leading-relaxed whitespace-pre-wrap text-text-muted">{v.content}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
