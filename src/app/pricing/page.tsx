import { getCurrentUser } from "@/lib/auth";
import { CREDIT_COSTS, PLANS, SIGNUP_BONUS_CREDITS, TOPUP_PACKS } from "@/lib/config";
import { fmtNum } from "@/lib/format";
import { BuyButton } from "@/components/BuyButton";
import { paymentsMode } from "@/lib/fake-payments";

export default async function PricingPage({ searchParams }: PageProps<"/pricing">) {
  const user = await getCurrentUser();
  const { checkout } = await searchParams;
  const loggedIn = Boolean(user);
  const fake = paymentsMode() === "fake";

  return (
    <div className="space-y-12">
      <div className="text-center">
        <h1 className="h1">Simple, credit-based pricing</h1>
        <p className="mt-2 muted">Monthly plans refill every billing period. Top-up credits never expire.</p>
        <p className="mx-auto mt-3 max-w-md rounded-lg bg-gold-soft px-3 py-2 text-xs">
          {fake ? (
            <>🧪 Testing mode — payments are simulated. Click <b>Buy</b> and the credits are added instantly. No card, no money.</>
          ) : (
            <>🧪 Testing mode — no real money is charged. Pay with card <b>4242 4242 4242 4242</b>, any future date, any CVC.</>
          )}
        </p>
        {checkout === "cancelled" && <p className="mt-3 text-sm text-ink-soft">Checkout cancelled — nothing was charged.</p>}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((p) => {
          const current = user?.plan === p.id;
          return (
            <div key={p.id} className={`card flex flex-col ${p.highlight ? "border-2 border-gold" : ""}`}>
              {p.highlight && <span className="badge mb-2 self-start bg-gold text-white">Most popular</span>}
              <h2 className="font-serif text-xl font-bold">{p.name}</h2>
              <p className="mt-2">
                <span className="text-3xl font-bold">${p.priceUsd}</span>
                <span className="muted">{p.priceUsd ? " / month" : ""}</span>
              </p>
              <p className="mt-1 text-sm font-semibold text-gold">
                {p.monthlyCredits ? `${fmtNum(p.monthlyCredits)} credits / month` : `${SIGNUP_BONUS_CREDITS} credits once`}
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-sm text-ink-soft">
                {p.features.map((f) => (
                  <li key={f}>✓ {f}</li>
                ))}
              </ul>
              <div className="mt-5">
                {current ? (
                  <p className="rounded-xl bg-paper py-2.5 text-center text-sm font-semibold">Your current plan</p>
                ) : p.priceUsd === 0 ? (
                  !loggedIn && <a href="/signup" className="btn-outline w-full">Sign up free</a>
                ) : user && user.plan !== "free" && !fake ? (
                  <BuyButton kind="portal" loggedIn className="btn-outline w-full">Change plan</BuyButton>
                ) : (
                  <BuyButton kind="plan" productId={p.id} loggedIn={loggedIn} className={p.highlight ? "btn-gold w-full" : "btn-primary w-full"}>
                    {user && user.plan !== "free" ? `Switch to ${p.name}` : `Choose ${p.name}`}
                  </BuyButton>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section>
        <h2 className="text-center font-serif text-2xl font-bold">Top-up packs</h2>
        <p className="mt-1 text-center muted">One-time purchase. These credits never expire.</p>
        <div className="mx-auto mt-6 grid max-w-3xl gap-4 sm:grid-cols-3">
          {TOPUP_PACKS.map((t) => (
            <div key={t.id} className="card text-center">
              <p className="text-2xl font-bold">{fmtNum(t.credits)}</p>
              <p className="muted">credits</p>
              <p className="mt-2 text-xl font-semibold">${t.priceUsd}</p>
              <div className="mt-4">
                <BuyButton kind="topup" productId={t.id} loggedIn={loggedIn}>Buy</BuyButton>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card mx-auto max-w-2xl">
        <h2 className="font-serif text-lg font-bold">What does each action cost?</h2>
        <table className="mt-3 w-full text-sm">
          <tbody className="divide-y divide-line">
            <tr><td className="py-2">Book outline</td><td className="text-right font-semibold">{CREDIT_COSTS["ghostwriting.outline"]}</td></tr>
            <tr><td className="py-2">Generate 1 chapter</td><td className="text-right font-semibold">{CREDIT_COSTS["ghostwriting.chapter"]}</td></tr>
            <tr><td className="py-2">Editing, per 1,000 words</td><td className="text-right font-semibold">{CREDIT_COSTS["editing.per1000Words"]}</td></tr>
            <tr><td className="py-2">Marketing kit</td><td className="text-right font-semibold">{CREDIT_COSTS["marketing.kit"]}</td></tr>
            <tr><td className="py-2">Export book (.docx / .md)</td><td className="text-right font-semibold">{CREDIT_COSTS["publishing.export"]}</td></tr>
          </tbody>
        </table>
      </section>
    </div>
  );
}
