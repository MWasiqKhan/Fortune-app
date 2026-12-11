import type { ReactNode } from "react";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

/**
 * Status pill. success = Done / Files ready · warning = In progress / Next · danger = Needs attention ·
 * info = Narrated / tips · neutral = Written / Optional.
 */
// Full class names (Tailwind only generates classes it can see written out)
const TONE: Record<Tone, string> = {
  success: "badge-success",
  warning: "badge-warning",
  danger: "badge-danger",
  info: "badge-info",
  neutral: "badge-neutral",
};

export function Badge({ tone = "neutral", children, className = "", title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return (
    <span className={`${TONE[tone]} ${className}`} title={title}>
      {children}
    </span>
  );
}
