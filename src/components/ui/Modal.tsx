"use client";

import { useEffect, useId, type ReactNode } from "react";
import { X } from "lucide-react";

/** Modal dialog on a dimmed backdrop. Esc / backdrop click closes it. */
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children?: ReactNode; footer?: ReactNode }) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full max-w-md rounded-[18px] border border-border bg-surface p-6 shadow-pop" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="font-serif text-[20px] leading-snug font-semibold text-ink">
            {title}
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mt-1 -mr-2 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-text-muted hover:bg-surface-active">
            <X size={18} strokeWidth={1.8} aria-hidden />
          </button>
        </div>
        {children && <div className="mt-2 text-[15px] text-text-muted">{children}</div>}
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
