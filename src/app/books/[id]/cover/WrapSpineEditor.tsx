"use client";

import { useRef } from "react";

export type Lines = { left: number; right: number };

/**
 * The author's one-picture cover with the two spine lines on top. Drag a line (or focus it and use the
 * arrow keys) to put it exactly on the edge of the spine. Left of the spine = back, right = front.
 */
export function WrapSpineEditor({ url, lines, onChange, disabled }: { url: string; lines: Lines; onChange: (l: Lines) => void; disabled?: boolean }) {
  const box = useRef<HTMLDivElement>(null);

  const move = (which: keyof Lines, x: number) => {
    const next = { ...lines, [which]: Math.min(0.85, Math.max(0.15, x)) };
    if (next.right - next.left < 0.003) return;
    onChange(next);
  };

  const startDrag = (which: keyof Lines) => (e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled || !box.current) return;
    e.preventDefault();
    const rect = box.current.getBoundingClientRect();
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const onMove = (ev: PointerEvent) => move(which, (ev.clientX - rect.left) / rect.width);
    const stop = () => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
  };

  const onKey = (which: keyof Lines) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.01 : 0.002;
    if (e.key === "ArrowLeft") { e.preventDefault(); move(which, lines[which] - step); }
    if (e.key === "ArrowRight") { e.preventDefault(); move(which, lines[which] + step); }
  };

  const pct = (n: number) => `${(n * 100).toFixed(2)}%`;
  const tag = "pointer-events-none absolute top-2 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-semibold tracking-[0.08em] text-white uppercase";
  const handle = (which: keyof Lines) => (
    <button
      type="button"
      role="slider"
      aria-label={which === "left" ? "Left edge of the spine" : "Right edge of the spine"}
      aria-valuemin={15}
      aria-valuemax={85}
      aria-valuenow={Math.round(lines[which] * 1000) / 10}
      aria-valuetext={`${(lines[which] * 100).toFixed(1)}% from the left`}
      disabled={disabled}
      onPointerDown={startDrag(which)}
      onKeyDown={onKey(which)}
      className="group absolute top-0 bottom-0 z-10 w-6 -translate-x-1/2 cursor-ew-resize touch-none focus-visible:outline-none"
      style={{ left: pct(lines[which]) }}
    >
      <span className="absolute top-0 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-[#f5c542] shadow-[0_0_0_1px_rgba(0,0,0,.45)] group-focus-visible:w-1" />
      <span className="absolute top-1/2 left-1/2 h-9 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black/50 bg-[#f5c542]" />
    </button>
  );

  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-md border border-border bg-surface-active select-none">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="Your full cover: back, spine and front" className="block h-auto w-full" draggable={false} />
      <div className="pointer-events-none absolute inset-y-0 border-x border-dashed border-white/70 bg-[#f5c542]/20" style={{ left: pct(lines.left), width: pct(lines.right - lines.left) }} />
      <span className={tag} style={{ left: "1.5%" }}>Back</span>
      <span className={tag} style={{ right: "1.5%" }}>Front</span>
      {handle("left")}
      {handle("right")}
    </div>
  );
}
