import Link from "next/link";

export type JourneyStep = {
  title: string;
  hint: string; // what this step does / current status
  href: string;
  done: boolean;
  optional?: boolean;
};

/** The road from idea to published book, with a tick for each finished step. */
export function BookJourney({ steps }: { steps: JourneyStep[] }) {
  const next = steps.findIndex((s) => !s.done && !s.optional);
  return (
    <section className="card">
      <h2 className="font-serif text-xl font-bold">Your book journey</h2>
      <p className="muted">From idea to published book — follow the steps in order.</p>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => {
          const isNext = i === next;
          return (
            <li key={s.title}>
              <Link
                href={s.href}
                className={`flex h-full items-start gap-3 rounded-xl border p-3 transition hover:border-gold ${
                  isNext ? "border-gold bg-gold-soft" : s.done ? "border-green-200 bg-green-50/50" : "border-line bg-white"
                }`}
              >
                <span
                  className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                    s.done ? "bg-green-600 text-white" : isNext ? "bg-gold text-white" : "bg-paper text-ink-soft"
                  }`}
                >
                  {s.done ? "✓" : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {s.title}
                    {s.optional && <span className="ml-1 text-xs font-normal text-ink-soft">(optional)</span>}
                  </span>
                  <span className="block text-xs text-ink-soft">{s.hint}</span>
                  {isNext && <span className="mt-1 block text-xs font-semibold text-gold">→ Next step</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
