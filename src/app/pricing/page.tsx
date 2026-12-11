import { Check } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { PLANS, PRICE_LIST, SIGNUP_BONUS_CREDITS, TOPUP_PACKS, TYPICAL_BOOK_CHAPTERS, TYPICAL_BOOK_CREDITS } from "@/lib/config";
import { canUseSimulatedPayments } from "@/lib/access";
import { fmtNum } from "@/lib/format";
import { BuyButton } from "@/components/BuyButton";
import { paymentsMode } from "@/lib/fake-payments";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pricing" };

export default async function PricingPage({ searchParams }: PageProps<"/pricing">) {
  const user = await getCurrentUser();
  const { checkout } = await searchParams;
  const loggedIn = Boolean(user);
  const fake = paymentsMode() === "fake";
  // Simulated payments give free credits, so only admins / allowlisted testers may use them.
  const comingSoon = fake && loggedIn && !canUseSimulatedPayments(user);
  // Cost table grouped by service
  const groups = PRICE_LIST.reduce<{ service: string; rows: typeof PRICE_LIST }[]>((out, r) => {
    const g = out.find((x) => x.service === r.service);
    if (g) g.rows.push(r);
    else out.push({ service: r.service, rows: [r] });
    return out;
  }, []);
  const note = "rounded-[12px] bg-surface-soft py-3 text-center text-[14px] font-semibold text-text-muted";

  return (
    <div className="space-y-14">
      <div className="text-center">
        <h1 className="h1">Simple, credit-based pricing</h1>
        <p className="mt-2 muted">Monthly plans refill every billing period. Top-up credits never expire.</p>
        <p className="mx-auto mt-4 max-w-lg rounded-[12px] border border-gold-soft-border bg-gold-soft px-4 py-2.5 text-[13px] text-gold-soft-text">
          {fake && !canUseSimulatedPayments(user) ? (
            <>Payments are coming soon. Every new account gets {SIGNUP_BONUS_CREDITS} free credits to try the services.</>
          ) : fake ? (
            <>
              Testing mode — payments are simulated. Click <b>Buy</b> and the credits are added instantly. No card, no money.
            </>
          ) : (
            <>
              Testing mode — no real money is charged. Pay with card <b>4242 4242 4242 4242</b>, any future date, any CVC.
            </>
          )}
        </p>
        {checkout === "cancelled" && <p className="mt-3 muted">Checkout cancelled — nothing was charged.</p>}
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PLANS.map((p) => {
          const current = user?.plan === p.id;
          return (
            <div key={p.id} className={`card relative flex flex-col ${p.highlight ? "border-2 border-ink" : ""}`}>
              {p.highlight && (
                <span className="absolute -top-3 left-6 rounded-full bg-ink px-3 py-1 text-[12px] font-semibold tracking-[0.04em] text-white uppercase">Most popular</span>
              )}
              <h2 className="font-serif text-[22px] font-semibold">{p.name}</h2>
              <p className="mt-2">
                <span className="font-serif text-[36px] leading-none font-semibold text-ink">${p.priceUsd}</span>
                <span className="muted">{p.priceUsd ? " / month" : ""}</span>
              </p>
              <p className="mt-2 text-[14px] font-semibold text-gold-text">
                {p.monthlyCredits ? `${fmtNum(p.monthlyCredits)} credits / month` : `${SIGNUP_BONUS_CREDITS} credits once`}
              </p>
              <ul className="mt-4 flex-1 space-y-2 text-[14px] text-text">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check size={16} strokeWidth={2} className="mt-0.5 shrink-0 text-success" aria-hidden />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {current ? (
                  <p className={note}>Your current plan</p>
                ) : comingSoon && p.priceUsd > 0 ? (
                  <p className={note}>Payments coming soon</p>
                ) : p.priceUsd === 0 ? (
                  !loggedIn && (
                    <a href="/signup" className="btn-secondary w-full">
                      Sign up free
                    </a>
                  )
                ) : user && user.plan !== "free" && !fake ? (
                  <BuyButton kind="portal" loggedIn className="btn-secondary w-full">
                    Change plan
                  </BuyButton>
                ) : (
                  <BuyButton kind="plan" productId={p.id} loggedIn={loggedIn} className={p.highlight ? "btn-primary w-full" : "btn-secondary w-full"}>
                    {user && user.plan !== "free" ? `Switch to ${p.name}` : `Choose ${p.name}`}
                  </BuyButton>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section>
        <h2 className="h2 text-center">Top-up packs</h2>
        <p className="mt-1 text-center muted">One-time purchase. These credits never expire.</p>
        <div className="mx-auto mt-6 grid max-w-3xl gap-4 sm:grid-cols-3">
          {TOPUP_PACKS.map((t) => (
            <div key={t.id} className="card text-center">
              <p className="font-serif text-[30px] leading-none font-semibold text-ink">{fmtNum(t.credits)}</p>
              <p className="muted mt-1">credits</p>
              <p className="mt-3 text-[20px] font-semibold text-text">${t.priceUsd}</p>
              <div className="mt-4">
                {comingSoon ? (
                  <p className={note}>Payments coming soon</p>
                ) : (
                  <BuyButton kind="topup" productId={t.id} loggedIn={loggedIn} className="btn-secondary w-full">
                    Buy
                  </BuyButton>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card mx-auto max-w-3xl p-0">
        <h2 className="px-6 pt-6 font-serif text-[22px] font-semibold">What does each action cost?</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[480px] text-[14px]">
            <thead className="text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
              <tr className="border-b border-border">
                <th scope="col" className="px-6 py-2 font-semibold">
                  Action
                </th>
                <th scope="col" className="px-6 py-2 text-right font-semibold">
                  Credits
                </th>
              </tr>
            </thead>
            {groups.map((g) => (
              <tbody key={g.service}>
                <tr>
                  <th scope="rowgroup" colSpan={2} className="bg-surface-active px-6 py-2 text-left text-[13px] font-semibold text-ink">
                    {g.service}
                  </th>
                </tr>
                {g.rows.map((r, i) => (
                  <tr key={r.action} className={i % 2 ? "bg-surface-soft" : ""}>
                    <td className="px-6 py-2.5 text-text">{r.action}</td>
                    <td className="px-6 py-2.5 text-right font-semibold whitespace-nowrap text-ink">{r.cost}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
        <p className="meta px-6 py-5">
          * A full book = outline + {TYPICAL_BOOK_CHAPTERS} chapters + AI cover + publishing files + marketing kit = {fmtNum(TYPICAL_BOOK_CREDITS)} credits (audiobook not
          included). If an AI job fails, its credits are refunded automatically.
        </p>
      </section>
    </div>
  );
}
