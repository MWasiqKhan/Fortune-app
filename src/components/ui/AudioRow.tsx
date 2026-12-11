import type { ReactNode } from "react";

/** One audio row: title + meta on the left, native player, actions on the right. */
export function AudioRow({ title, meta, src, actions }: { title: ReactNode; meta?: ReactNode; src?: string | null; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-3">
      <div className="min-w-40 flex-1">
        <p className="text-[15px] font-semibold text-ink">{title}</p>
        {meta && <p className="meta">{meta}</p>}
      </div>
      {src && <audio controls preload="none" src={src} className="h-10 w-full max-w-xs" />}
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
