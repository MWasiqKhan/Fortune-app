import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PRICE_LIST, SERVICES, SIGNUP_BONUS_CREDITS } from "@/lib/config";
import { APP_NAME, APP_TAGLINE, COMPANY_NAME } from "@/lib/brand";

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  const services = Object.values(SERVICES);
  const live = services.filter((s) => s.live);
  const soon = services.filter((s) => !s.live);

  return (
    <div className="space-y-16">
      <section className="mx-auto max-w-3xl pt-4 text-center sm:pt-10">
        <p className="font-serif text-3xl font-bold sm:text-4xl">{APP_NAME}</p>
        <p className="mt-1 text-sm tracking-wide text-ink-soft italic">{APP_TAGLINE}</p>
        <span className="badge mt-5 bg-gold-soft text-ink">✦ {SIGNUP_BONUS_CREDITS} free credits when you sign up</span>
        <h1 className="mt-5 font-serif text-4xl leading-tight font-bold sm:text-6xl">
          Write, publish & market your book <span className="text-gold-text">with AI</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-ink-soft">
          {APP_NAME} by {COMPANY_NAME} takes authors from idea to a launch-ready book — manuscript, cover, Amazon files, marketing and audiobook. Pay only for
          what you use with simple credits.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/signup" className="btn-primary px-6 py-3 text-base">Start free</Link>
          <Link href="/pricing" className="btn-outline px-6 py-3 text-base">See pricing</Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {live.map((s) => (
          <div key={s.name} className="card">
            <div className="text-3xl">{s.icon}</div>
            <h3 className="mt-3 font-serif text-xl font-bold">{s.name}</h3>
            <p className="mt-2 muted">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="card mx-auto max-w-2xl">
        <h2 className="font-serif text-xl font-bold">How credits work</h2>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {PRICE_LIST.map((p) => (
            <li key={p.action}>
              {p.action} — <b>{p.cost}</b>
              {/^\d+$/.test(p.cost) ? " credits" : ""}
            </li>
          ))}
          <li>↩️ Failed AI job? Credits refunded automatically</li>
        </ul>
      </section>

      {soon.length > 0 && (
        <section className="text-center">
          <p className="muted">Coming soon: {soon.map((s) => s.name).join(" · ")}</p>
        </section>
      )}
    </div>
  );
}
