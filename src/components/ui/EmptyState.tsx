import type { ReactNode } from "react";

/** Empty state: short text + one action. */
export function EmptyState({ title, text, action, icon }: { title: string; text?: string; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center gap-3 py-10 text-center">
      {icon && <span className="grid h-12 w-12 place-items-center rounded-xl bg-surface-active text-ink">{icon}</span>}
      <p className="font-serif text-[18px] font-semibold text-ink">{title}</p>
      {text && <p className="muted max-w-md">{text}</p>}
      {action}
    </div>
  );
}
