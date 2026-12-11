import Link from "next/link";
import { Check } from "lucide-react";

export type JourneyStep = {
  title: string;
  hint: string; // what this step does / current status
  href: string;
  done: boolean;
  optional?: boolean;
};

/**
 * One journey step card, three states:
 *  done = white + green ✓ "Done" · next = gold-soft + ink number "Next step" · other = white + neutral number ("Optional").
 */
export function JourneyStepCard({ step, number, state }: { step: JourneyStep; number: number; state: "done" | "next" | "todo" }) {
  return (
    <Link
      href={step.href}
      className={`flex h-full items-start gap-3 rounded-[14px] border p-4 transition-colors ${
        state === "next" ? "border-gold-soft-border bg-gold-soft hover:border-gold-strong" : "border-border bg-surface hover:border-gold-soft-border"
      }`}
    >
      <span
        aria-hidden
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-semibold ${
          state === "done" ? "bg-success text-white" : state === "next" ? "bg-ink text-white" : "bg-neutral-bg text-text-muted"
        }`}
      >
        {state === "done" ? <Check size={16} strokeWidth={2.4} /> : number}
      </span>
      <span className="min-w-0">
        <span className={`block text-[12px] font-semibold tracking-[0.06em] uppercase ${state === "done" ? "text-success" : state === "next" ? "text-gold-soft-text" : "text-text-muted"}`}>
          {state === "done" ? "Done" : state === "next" ? "Next step" : step.optional ? "Optional" : "Not started"}
        </span>
        <span className="mt-0.5 block text-[15px] font-semibold text-ink">{step.title}</span>
        <span className="block text-[13px] text-text-muted">{step.hint}</span>
      </span>
    </Link>
  );
}

/** The road from idea to published book. */
export function BookJourney({ steps }: { steps: JourneyStep[] }) {
  const next = steps.findIndex((s) => !s.done && !s.optional);
  return (
    <section>
      <h2 className="h2">Your book journey</h2>
      <p className="muted">From idea to published book — follow the steps in order.</p>
      <ol className="mt-4 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
        {steps.map((s, i) => (
          <li key={s.title}>
            <JourneyStepCard step={s} number={i + 1} state={s.done ? "done" : i === next ? "next" : "todo"} />
          </li>
        ))}
      </ol>
    </section>
  );
}
