import Link from "next/link";
import { ArrowRight, BookPlus, CheckCircle2, FileUp } from "lucide-react";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { getPlan, SERVICE_CARDS, unitWords } from "@/lib/config";
import { bookStatuses, STATUS_TONE } from "@/lib/book-status";
import { journeySteps, loadJourneyBooks, nextStep } from "@/lib/book-journey";
import { refundStaleJobs } from "@/lib/jobs";
import { fileUrl } from "@/lib/book-files";
import { fmtDate, fmtNum, jobLabel } from "@/lib/format";
import { BuyButton } from "@/components/BuyButton";
import { StatusBadge } from "@/components/StatusBadge";
import { ServiceCard } from "@/components/ServiceCard";
import { BookCover } from "@/components/ui/BookCover";
import { Badge } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { paymentsMode, renewFakePlanIfDue } from "@/lib/fake-payments";
import { Greeting } from "./Greeting";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Dashboard" };

const sectionHead = (title: string, link?: { href: string; label: string }) => (
  <div className="mb-4 flex items-end justify-between gap-3">
    <h2 className="h2">{title}</h2>
    {link && (
      <Link href={link.href} className="link inline-flex items-center gap-1 text-[14px]">
        {link.label} <ArrowRight size={15} strokeWidth={1.8} aria-hidden />
      </Link>
    )}
  </div>
);

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  let user = await pageUser();
  await refundStaleJobs(user.id);
  await renewFakePlanIfDue(user.id);
  user = await pageUser(); // re-read balance in case a refund just happened
  const { checkout, plan: planParam } = await searchParams;
  const fake = paymentsMode() === "fake";

  const [books, jobs, txs] = await Promise.all([
    loadJourneyBooks(user.id, 8),
    db.job.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.creditTransaction.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 15 }),
  ]);
  const plan = getPlan(user.plan);
  const statuses = await bookStatuses(books.map((b) => b.id));
  const bookTitle = new Map(books.map((b) => [b.id, b.title]));
  const missing = [...new Set(jobs.map((j) => j.bookId).filter((id): id is string => Boolean(id) && !bookTitle.has(id!)))];
  if (missing.length) for (const b of await db.book.findMany({ where: { id: { in: missing } }, select: { id: true, title: true } })) bookTitle.set(b.id, b.title);

  // "Continue your book": the most recently active book
  const current = books[0];
  const steps = current ? journeySteps(current) : [];
  const next = nextStep(steps);
  const doneSteps = steps.filter((s) => s.done).length;
  const firstName = (user.name ?? "").trim().split(/\s+/)[0] ?? "";

  return (
    <div className="space-y-8">
      <Greeting firstName={firstName} />

      {checkout === "success" && (
        <div role="status" className="flex items-start gap-2 rounded-[12px] border border-success/30 bg-success-bg p-4 text-[14px] text-success">
          <CheckCircle2 size={18} strokeWidth={1.8} className="mt-0.5 shrink-0" aria-hidden />
          {fake ? "Test payment done — your credits have been added." : "Payment received! Your credits will appear in a few seconds — refresh the page if you don't see them yet."}
        </div>
      )}
      {planParam === "cancelled" && (
        <div role="status" className="rounded-[12px] border border-border bg-surface p-4 text-[14px]">
          Your plan was cancelled. You are on the Free plan now; top-up credits are kept.
        </div>
      )}

      {/* Top row: continue + start something new */}
      <section className="grid gap-4 lg:grid-cols-3">
        {current ? (
          <div className="flex flex-col gap-5 rounded-[18px] bg-ink p-6 text-on-ink sm:flex-row lg:col-span-2">
            <BookCover id={current.id} title={current.title} author={current.authorName} src={current.coverFileId ? fileUrl(current.coverFileId) : null} width={112} />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[12px] font-semibold tracking-[0.08em] text-gold uppercase">Continue your book</span>
              <h2 className="mt-1 font-serif text-[26px] leading-tight font-semibold text-on-ink sm:text-[28px]">{current.title}</h2>
              <p className="mt-1 text-[14px] text-on-ink/80">
                {current.genre} · {current.chapters.length} {unitWords(current).many} · {statuses.get(current.id)!.label}
              </p>
              {next && (
                <p className="mt-2 text-[14px] text-on-ink">
                  Next: {next.title.toLowerCase()} <span className="text-on-ink/70">({next.hint})</span>
                </p>
              )}
              <div className="mt-4 flex items-center gap-3">
                <div className="progress flex-1 bg-white/15" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneSteps} aria-label="Book progress">
                  <span style={{ width: `${(doneSteps / steps.length) * 100}%`, background: "var(--gold)" }} />
                </div>
                <span className="text-[13px] whitespace-nowrap text-on-ink/80">
                  {doneSteps} of {steps.length} steps
                </span>
              </div>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href={`/books/${current.id}`} className="btn-accent">
                  Open book
                </Link>
                {next && (
                  <Link href={next.href} className="btn border border-on-ink/40 text-on-ink hover:bg-white/10">
                    {next.title}
                  </Link>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[18px] bg-ink p-6 text-on-ink lg:col-span-2">
            <span className="text-[12px] font-semibold tracking-[0.08em] text-gold uppercase">Welcome</span>
            <h2 className="mt-1 font-serif text-[28px] font-semibold text-on-ink">Write your first book</h2>
            <p className="mt-1 max-w-lg text-[15px] text-on-ink/80">Start from an idea and let the AI write it with you — or bring a manuscript you already wrote.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="/books/new" className="btn-accent">
                Write a book with AI
              </Link>
              <Link href="/services/start?service=import" className="btn border border-on-ink/40 text-on-ink hover:bg-white/10">
                Import my manuscript
              </Link>
            </div>
          </div>
        )}

        <div className="card">
          <h2 className="font-serif text-[20px] font-semibold">Start something new</h2>
          <div className="mt-3 space-y-2">
            {[
              { href: "/books/new", icon: BookPlus, title: "Write a book with AI", text: "Idea → outline → chapters" },
              { href: "/services/start?service=import", icon: FileUp, title: "Import my manuscript", text: "Word, text or Markdown · free" },
            ].map((o) => (
              <Link key={o.href} href={o.href} className="flex items-center gap-3 rounded-[12px] border border-border p-3 hover:border-gold-soft-border hover:bg-surface-soft">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-surface-active text-ink">
                  <o.icon size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-ink">{o.title}</span>
                  <span className="meta">{o.text}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Services */}
      <section>
        {sectionHead("Services", { href: "/services", label: "All services" })}
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(220px,1fr))]">
          {SERVICE_CARDS.map((s) => (
            <ServiceCard key={s.tag} {...s} />
          ))}
        </div>
      </section>

      {/* My books */}
      <section>
        {sectionHead("My books", books.length ? { href: "/books", label: "View all" } : undefined)}
        {books.length === 0 ? (
          <div className="card text-center">
            <p className="muted">No books yet.</p>
            <Link href="/books/new" className="btn-primary mt-3">
              Create your first book
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 [grid-template-columns:repeat(auto-fill,minmax(160px,1fr))] sm:[grid-template-columns:repeat(auto-fill,minmax(200px,1fr))]">
            {books.map((b) => {
              const st = statuses.get(b.id)!;
              return (
                <Link key={b.id} href={`/books/${b.id}`} className="group flex flex-col gap-3 rounded-[16px] p-2 hover:bg-surface">
                  <BookCover id={b.id} title={b.title} author={b.authorName} src={b.coverFileId ? fileUrl(b.coverFileId) : null} width={132} />
                  <span>
                    <span className="block text-[15px] font-semibold text-ink group-hover:underline">{b.title}</span>
                    <span className="meta block">
                      {b.genre} · {b.chapters.length} {unitWords(b).many}
                    </span>
                    <Badge tone={STATUS_TONE[st.tone]} className="mt-1.5">
                      {st.label}
                    </Badge>
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent activity */}
      <section>
        {sectionHead("Recent activity", { href: "#credits", label: "Credit history" })}
        <div className="card p-0">
          {jobs.length === 0 ? (
            <p className="p-5 muted">No AI jobs yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {jobs.map((j) => (
                <li key={j.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                  <span
                    aria-hidden
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${j.status === "SUCCEEDED" ? "bg-success" : j.status === "RUNNING" ? "bg-info" : "bg-danger"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-medium text-ink">
                      {jobLabel(j.type)}
                      {j.bookId && bookTitle.get(j.bookId) ? ` · ${bookTitle.get(j.bookId)}` : ""}
                    </span>
                    <span className="meta">{fmtDate(j.createdAt)}</span>
                  </span>
                  <StatusBadge status={j.status} refunded={j.refunded} />
                  <span className={`w-20 text-right text-[14px] font-semibold whitespace-nowrap ${j.refunded ? "text-success" : "text-text"}`}>
                    {j.refunded ? `+${j.cost}` : j.cost ? `−${j.cost}` : "0"} cr
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Plan & credits (everything from the old credit cards + full history) */}
      <section id="credits" className="scroll-mt-24">
        {sectionHead("Plan & credits", { href: "/pricing", label: "Plans & credits" })}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="card">
            <p className="eyebrow">Total credits</p>
            <p className="mt-1 font-serif text-[34px] leading-none font-semibold text-ink">{fmtNum(user.credits)}</p>
            <Link href="/pricing" className="btn-primary mt-4">
              Buy credits
            </Link>
          </div>
          <div className="card">
            <p className="muted">Plan credits</p>
            <p className="mt-1 text-[22px] font-semibold text-ink">{fmtNum(user.planCredits)}</p>
            <p className="meta">{user.planRenewsAt ? `Reset on ${fmtDate(user.planRenewsAt)}` : "From a monthly plan · reset each billing period"}</p>
            <p className="mt-3 muted">Top-up credits</p>
            <p className="mt-1 text-[22px] font-semibold text-ink">{fmtNum(user.topupCredits)}</p>
            <p className="meta">Never expire</p>
          </div>
          <div className="card">
            <p className="muted">Current plan</p>
            <p className="mt-1 font-serif text-[24px] font-semibold text-ink">{plan.name}</p>
            <p className="meta">{plan.monthlyCredits ? `${fmtNum(plan.monthlyCredits)} credits / month` : "No monthly credits"}</p>
            {plan.monthlyCredits > 0 && <ProgressBar className="mt-3" value={user.credits} max={plan.monthlyCredits} label="Credits left this month" />}
            <div className="mt-4 flex flex-wrap gap-2">
              {user.plan === "free" ? (
                <Link href="/pricing" className="btn-secondary">
                  Upgrade
                </Link>
              ) : fake ? (
                <>
                  <Link href="/pricing" className="btn-secondary">
                    Change plan
                  </Link>
                  <BuyButton kind="portal" loggedIn className="btn-danger" confirmText="Cancel your plan? Unused plan credits will be removed (top-up credits stay).">
                    Cancel plan
                  </BuyButton>
                </>
              ) : (
                <BuyButton kind="portal" loggedIn className="btn-secondary">
                  Manage subscription
                </BuyButton>
              )}
            </div>
          </div>
        </div>

        <div className="card mt-4 p-0">
          <h3 className="px-5 pt-5 font-serif text-[18px] font-semibold">Credit history</h3>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-[14px]">
              <tbody className="divide-y divide-border">
                {txs.map((t, i) => (
                  <tr key={t.id} className={i % 2 ? "bg-surface-soft" : ""}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-ink">{t.description}</p>
                      <p className="meta">{fmtDate(t.createdAt)}</p>
                    </td>
                    <td className={`px-3 py-3 text-right font-semibold whitespace-nowrap ${t.amount >= 0 ? "text-success" : "text-text"}`}>
                      {t.amount >= 0 ? "+" : "−"}
                      {fmtNum(Math.abs(t.amount))}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap text-text-muted">= {fmtNum(t.balanceAfter)}</td>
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
