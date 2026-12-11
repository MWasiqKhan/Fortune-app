import Link from "next/link";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { getPlan } from "@/lib/config";
import { bookStatuses } from "@/lib/book-status";
import { refundStaleJobs } from "@/lib/jobs";
import { fmtDate, fmtNum, jobLabel } from "@/lib/format";
import { BuyButton } from "@/components/BuyButton";
import { StatusBadge } from "@/components/StatusBadge";
import { paymentsMode, renewFakePlanIfDue } from "@/lib/fake-payments";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  let user = await pageUser();
  await refundStaleJobs(user.id);
  await renewFakePlanIfDue(user.id);
  user = await pageUser(); // re-read balance in case a refund just happened
  const { checkout, plan: planParam } = await searchParams;
  const fake = paymentsMode() === "fake";

  const [books, jobs, txs] = await Promise.all([
    db.book.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: { _count: { select: { chapters: true } } },
    }),
    db.job.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.creditTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);
  const plan = getPlan(user.plan);
  const statuses = await bookStatuses(books.map((b) => b.id));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="h1">Hi{user.name ? `, ${user.name}` : ""} 👋</h1>
        <p className="muted">Here&apos;s your writing studio.</p>
      </div>

      {checkout === "success" && (
        <div className="rounded-xl border border-success/40 bg-success-bg p-4 text-sm text-success">
          {fake ? "✅ Test payment done — your credits have been added." : "✅ Payment received! Your credits will appear in a few seconds — refresh the page if you don't see them yet."}
        </div>
      )}

      {planParam === "cancelled" && (
        <div className="rounded-xl border border-line bg-white p-4 text-sm">Your plan was cancelled. You are on the Free plan now; top-up credits are kept.</div>
      )}

      <section className="grid gap-4 sm:grid-cols-3">
        <div className="card bg-ink text-white">
          <p className="text-sm opacity-80">Total credits</p>
          <p className="mt-1 text-4xl font-bold text-gold-text">{fmtNum(user.credits)}</p>
          <div className="mt-4">
            <Link href="/pricing" className="btn-gold py-2">Buy credits</Link>
          </div>
        </div>
        <div className="card">
          <p className="muted">Plan credits</p>
          <p className="mt-1 text-2xl font-bold">{fmtNum(user.planCredits)}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {user.planRenewsAt ? `Reset on ${fmtDate(user.planRenewsAt)}` : "From a monthly plan · reset each billing period"}
          </p>
          <p className="mt-3 muted">Top-up credits</p>
          <p className="mt-1 text-2xl font-bold">{fmtNum(user.topupCredits)}</p>
          <p className="mt-1 text-xs text-ink-soft">Never expire</p>
        </div>
        <div className="card">
          <p className="muted">Current plan</p>
          <p className="mt-1 font-serif text-2xl font-bold">{plan.name}</p>
          <p className="mt-1 text-xs text-ink-soft">
            {plan.monthlyCredits ? `${fmtNum(plan.monthlyCredits)} credits / month` : "No monthly credits"}
          </p>
          <div className="mt-4">
            {user.plan === "free" ? (
              <Link href="/pricing" className="btn-outline py-2">Upgrade</Link>
            ) : (
              fake ? (
              <div className="flex flex-wrap gap-2">
                <Link href="/pricing" className="btn-outline py-2">Change plan</Link>
                <BuyButton kind="portal" loggedIn className="btn-danger py-2" confirmText="Cancel your plan? Unused plan credits will be removed (top-up credits stay).">Cancel plan</BuyButton>
              </div>
            ) : (
              <BuyButton kind="portal" loggedIn className="btn-outline py-2">Manage subscription</BuyButton>
            )
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/books/new" className="card hover:border-gold">
          <p className="text-2xl">✍️</p>
          <p className="mt-2 font-semibold">Start a new book</p>
          <p className="muted">Ghostwriting: idea → outline → chapters</p>
        </Link>
        <Link href="/editing" className="card hover:border-gold">
          <p className="text-2xl">🔍</p>
          <p className="mt-2 font-semibold">Edit some text</p>
          <p className="muted">Proofread, line edit, feedback</p>
        </Link>
        <Link href="/books" className="card hover:border-gold">
          <p className="text-2xl">📣</p>
          <p className="mt-2 font-semibold">Market a book</p>
          <p className="muted">Open a book → Marketing kit</p>
        </Link>
        <Link href="/illustrations" className="card hover:border-gold">
          <p className="text-2xl">🖼️</p>
          <p className="mt-2 font-semibold">Illustrate a book</p>
          <p className="muted">One style, same characters on every page</p>
        </Link>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-serif text-xl font-bold">My books</h2>
          <Link href="/books" className="text-sm font-semibold underline">View all</Link>
        </div>
        {books.length === 0 ? (
          <div className="card text-center muted">
            No books yet. <Link href="/books/new" className="font-semibold text-ink underline">Create your first book</Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {books.map((b) => (
              <Link key={b.id} href={`/books/${b.id}`} className="card hover:border-gold">
                <p className="font-serif text-lg font-bold">{b.title}</p>
                <p className="muted">{b.genre} · {statuses.get(b.id)!.label}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="mb-3 font-serif text-xl font-bold">Recent jobs</h2>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {jobs.length === 0 && (
                  <tr><td className="p-4 muted">No AI jobs yet.</td></tr>
                )}
                {jobs.map((j) => (
                  <tr key={j.id}>
                    <td className="p-3">
                      <p className="font-medium">{jobLabel(j.type)}</p>
                      <p className="text-xs text-ink-soft">{fmtDate(j.createdAt)}</p>
                    </td>
                    <td className="p-3"><StatusBadge status={j.status} refunded={j.refunded} /></td>
                    <td className="p-3 text-right whitespace-nowrap">{j.cost} cr</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h2 className="mb-3 font-serif text-xl font-bold">Credit history</h2>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-line">
                {txs.map((t) => (
                  <tr key={t.id}>
                    <td className="p-3">
                      <p className="font-medium">{t.description}</p>
                      <p className="text-xs text-ink-soft">{fmtDate(t.createdAt)}</p>
                    </td>
                    <td className={`p-3 text-right font-semibold whitespace-nowrap ${t.amount >= 0 ? "text-success" : "text-danger"}`}>
                      {t.amount >= 0 ? "+" : ""}{fmtNum(t.amount)}
                    </td>
                    <td className="p-3 text-right text-xs whitespace-nowrap text-ink-soft">= {fmtNum(t.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
