import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { CREDIT_COSTS, SERVICES, SIGNUP_BONUS_CREDITS } from "@/lib/config";

const LIVE = [
  { icon: "✍️", title: "Ghostwriting", text: "Turn an idea into an outline, then write each chapter with AI. Edit and regenerate anytime." },
  { icon: "🔍", title: "Editing", text: "Proofreading, line editing and developmental feedback — shown side by side with your original." },
  { icon: "📣", title: "Marketing", text: "Blurb, Amazon description, 7 KDP keywords, social posts, ad copy and a launch email sequence." },
];

export default async function Home() {
  if (await getCurrentUser()) redirect("/dashboard");
  const soon = Object.values(SERVICES).filter((s) => !s.live);

  return (
    <div className="space-y-16">
      <section className="mx-auto max-w-3xl pt-4 text-center sm:pt-10">
        <span className="badge bg-gold-soft text-ink">✦ {SIGNUP_BONUS_CREDITS} free credits when you sign up</span>
        <h1 className="mt-5 font-serif text-4xl leading-tight font-bold sm:text-6xl">
          Write, edit & market your book <span className="text-gold">with AI</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-ink-soft">
          Fortune Publishers helps authors go from idea to a launch-ready book. Pay only for what you use with simple credits.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/signup" className="btn-primary px-6 py-3 text-base">Start free</Link>
          <Link href="/pricing" className="btn-outline px-6 py-3 text-base">See pricing</Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {LIVE.map((s) => (
          <div key={s.title} className="card">
            <div className="text-3xl">{s.icon}</div>
            <h3 className="mt-3 font-serif text-xl font-bold">{s.title}</h3>
            <p className="mt-2 muted">{s.text}</p>
          </div>
        ))}
      </section>

      <section className="card mx-auto max-w-2xl">
        <h2 className="font-serif text-xl font-bold">How credits work</h2>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <li>📝 Book outline — <b>{CREDIT_COSTS["ghostwriting.outline"]}</b> credits</li>
          <li>📖 One chapter — <b>{CREDIT_COSTS["ghostwriting.chapter"]}</b> credits</li>
          <li>🔍 Editing — <b>{CREDIT_COSTS["editing.per1000Words"]}</b> credits / 1,000 words</li>
          <li>📣 Marketing kit — <b>{CREDIT_COSTS["marketing.kit"]}</b> credits</li>
          <li>📦 Export .docx/.md — <b>{CREDIT_COSTS["publishing.export"]}</b> credits</li>
          <li>↩️ Failed AI job? Credits refunded automatically</li>
        </ul>
      </section>

      <section className="text-center">
        <p className="muted">Coming soon: {soon.map((s) => s.name).join(" · ")}</p>
      </section>
    </div>
  );
}
