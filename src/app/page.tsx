import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, RotateCcw, Star } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { PLANS, PRICE_LIST, SERVICE_CARDS, SERVICES, SIGNUP_BONUS_CREDITS } from "@/lib/config";
import { APP_NAME, COMPANY_NAME } from "@/lib/brand";
import { fmtNum } from "@/lib/format";
import { LogoMark } from "@/components/shell/Logo";
import { ServiceCard } from "@/components/ServiceCard";
import { BookCover } from "@/components/ui/BookCover";

// Sample covers for the hero row (placeholders in the six cover colours)
const SAMPLES = [
  { id: "a", title: "The Last Lighthouse", author: "M. Reyes" },
  { id: "bb", title: "Salt & Paint", author: "J. Okafor" },
  { id: "ccc", title: "Pip and the Lost Star", author: "A. Hart" },
  { id: "dddd", title: "Quiet Money", author: "S. Lin" },
  { id: "eeeee", title: "Where the Tide Turns", author: "R. Clarke" },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  const soon = Object.values(SERVICES).filter((s) => !s.live);

  return (
    <div className="space-y-20">
      {/* Hero */}
      <section className="mx-auto max-w-3xl pt-6 text-center sm:pt-12">
        <div className="flex justify-center">
          <LogoMark size={56} />
        </div>
        <p className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-gold-soft-border bg-gold-soft px-3 py-1 text-[13px] font-semibold text-gold-soft-text">
          <Star size={14} strokeWidth={1.8} className="fill-gold-strong text-gold-strong" aria-hidden />
          {SIGNUP_BONUS_CREDITS} free credits when you sign up
        </p>
        <h1 className="mt-5 font-serif text-[40px] leading-[1.08] font-semibold text-ink sm:text-[60px]">
          Write, publish & market your book <span className="text-gold-text">with AI</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-[17px] text-text-muted">
          {APP_NAME} by {COMPANY_NAME} takes authors from idea to a launch-ready book — manuscript, cover, Amazon files, marketing and audiobook. Pay only
          for what you use with simple credits.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/signup" className="btn-primary px-6">
            Start free
          </Link>
          <Link href="/pricing" className="btn-secondary px-6">
            See pricing
          </Link>
        </div>
      </section>

      {/* Sample covers */}
      <section aria-label="Example books" className="flex justify-center gap-4 overflow-hidden sm:gap-6">
        {SAMPLES.map((b, i) => (
          <BookCover key={b.id} id={b.id} title={b.title} author={b.author} width={120} className={i > 2 ? "hidden sm:flex" : ""} />
        ))}
      </section>

      {/* Services */}
      <section>
        <h2 className="h2 text-center">Everything a book needs</h2>
        <p className="mt-1 text-center muted">Use one service or all of them — on a book the AI writes with you, or on your own manuscript.</p>
        <div className="mt-6 grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
          {SERVICE_CARDS.map((s) => (
            <ServiceCard key={s.tag} {...s} href="/signup" />
          ))}
        </div>
      </section>

      {/* How credits work */}
      <section className="card mx-auto max-w-3xl">
        <h2 className="h2">How credits work</h2>
        <p className="muted">Every action has a fixed price in credits. You always see it before you click.</p>
        <ul className="mt-4 grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2">
          {PRICE_LIST.map((p) => (
            <li key={p.action} className="flex justify-between gap-3 border-b border-border py-2">
              <span className="text-text">{p.action}</span>
              <b className="shrink-0 text-ink">
                {p.cost}
                {/^\d+$/.test(p.cost) ? " cr" : ""}
              </b>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex items-center gap-2 text-[14px] text-success">
          <RotateCcw size={16} strokeWidth={1.8} aria-hidden /> Failed AI job? Credits are refunded automatically.
        </p>
      </section>

      {/* Pricing */}
      <section>
        <h2 className="h2 text-center">Pricing</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <div key={p.id} className={`card relative flex flex-col ${p.highlight ? "border-2 border-ink" : ""}`}>
              {p.highlight && (
                <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-1 text-[12px] font-semibold tracking-[0.04em] text-white uppercase">Most popular</span>
              )}
              <h3 className="font-serif text-[20px] font-semibold">{p.name}</h3>
              <p className="mt-1">
                <span className="font-serif text-[30px] font-semibold text-ink">${p.priceUsd}</span>
                <span className="muted">{p.priceUsd ? " / month" : ""}</span>
              </p>
              <p className="text-[14px] font-semibold text-gold-text">
                {p.monthlyCredits ? `${fmtNum(p.monthlyCredits)} credits / month` : `${SIGNUP_BONUS_CREDITS} credits once`}
              </p>
              <ul className="mt-3 flex-1 space-y-1.5 text-[14px]">
                {p.features.slice(0, 3).map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-success" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-6 text-center">
          <Link href="/pricing" className="link">
            See full pricing and top-up packs
          </Link>
        </div>
      </section>

      {soon.length > 0 && (
        <section className="text-center">
          <p className="muted">Coming soon: {soon.map((s) => s.name).join(" · ")}</p>
        </section>
      )}

      <section className="rounded-[18px] bg-ink px-6 py-10 text-center text-on-ink">
        <h2 className="font-serif text-[30px] font-semibold text-on-ink">Start your book today</h2>
        <p className="mt-2 text-on-ink/80">{SIGNUP_BONUS_CREDITS} free credits — enough for an outline and your first chapters.</p>
        <Link href="/signup" className="btn-accent mt-6">
          Start free
        </Link>
      </section>
    </div>
  );
}
