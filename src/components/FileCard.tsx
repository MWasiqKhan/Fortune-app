import type { LucideIcon } from "lucide-react";

/** One downloadable file: icon, name, short note, and Download (+ optional Preview) buttons. */
export function FileCard({ icon: Icon, title, note, download, preview, cta = "Download" }: { icon: LucideIcon; title: string; note: string; download: string; preview?: string; cta?: string }) {
  return (
    <div className="flex flex-col rounded-[14px] border border-border p-4">
      <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-active text-ink">
        <Icon size={20} strokeWidth={1.8} aria-hidden />
      </span>
      <p className="mt-3 text-[15px] font-semibold text-ink">{title}</p>
      <p className="meta">{note}</p>
      {preview ? (
        <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
          <a href={preview} target="_blank" rel="noreferrer" className="btn-secondary">Preview</a>
          <a href={download} className="btn-primary">{cta}</a>
        </div>
      ) : (
        <div className="mt-auto pt-3">
          <a href={download} className="btn-primary w-full">{cta}</a>
        </div>
      )}
    </div>
  );
}
