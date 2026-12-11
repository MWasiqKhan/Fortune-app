import Link from "next/link";
import { db } from "@/lib/db";
import { pageAdmin } from "@/lib/auth";
import { daysAgo, fmtDate, fmtMoney, fmtNum, jobLabel } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { AdjustCredits } from "./AdjustCredits";
import { APP_NAME } from "@/lib/brand";
import { CopyLink, CreateInvite, ToggleInvite } from "./Invites";
import { ImageProviderTest } from "./ImageTest";
import { chapterEnding, isCompleteChapter } from "@/lib/chapter-check";
import { dailyLimits, signupMode } from "@/lib/access";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Admin" };

const TABS = ["overview", "users", "jobs", "payments", "invites", "content"] as const;

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await pageAdmin();
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab as (typeof TABS)[number]) ? (sp.tab as (typeof TABS)[number]) : "overview";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  return (
    <div className="space-y-6">
      <h1 className="h1">{APP_NAME} admin</h1>
      <nav aria-label="Admin sections" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl border border-border bg-surface-soft p-1">
        {TABS.map((t) => (
          <Link
            key={t}
            href={`/admin?tab=${t}`}
            aria-current={tab === t ? "page" : undefined}
            className={`flex min-h-10 items-center rounded-lg px-4 text-[14px] font-semibold whitespace-nowrap capitalize ${tab === t ? "bg-surface text-ink shadow-card" : "text-text-muted hover:text-ink"}`}
          >
            {t === "content" ? "Content check" : t}
          </Link>
        ))}
      </nav>
      {tab === "overview" && <Overview />}
      {tab === "users" && <Users q={q} />}
      {tab === "jobs" && <Jobs />}
      {tab === "payments" && <Payments />}
      {tab === "invites" && <Invites />}
      {tab === "content" && <ContentCheck />}
    </div>
  );
}

async function Overview() {
  const since = daysAgo(30);
  const [users, revenue, revenue30, jobs, failed, spent, paying] = await Promise.all([
    db.user.count(),
    db.payment.aggregate({ _sum: { amountCents: true }, where: { fake: false } }),
    db.payment.aggregate({ _sum: { amountCents: true }, where: { fake: false, createdAt: { gte: since } } }),
    db.job.count(),
    db.job.count({ where: { status: "FAILED" } }),
    db.creditTransaction.aggregate({ _sum: { amount: true }, where: { type: "SPEND" } }),
    db.user.count({ where: { NOT: { plan: "free" } } }),
  ]);
  const fakeRevenue = await db.payment.aggregate({ _sum: { amountCents: true }, where: { fake: true } });
  const byType = await db.job.groupBy({ by: ["type"], _count: { _all: true }, _sum: { cost: true }, orderBy: { _count: { type: "desc" } } });

  const stats = [
    { label: "Users", value: fmtNum(users) },
    { label: "Paying subscribers", value: fmtNum(paying) },
    { label: "Revenue (Stripe, all time)", value: fmtMoney(revenue._sum.amountCents ?? 0) },
    { label: "Simulated purchases (fake)", value: fmtMoney(fakeRevenue._sum.amountCents ?? 0) },
    { label: "Revenue (Stripe, 30 days)", value: fmtMoney(revenue30._sum.amountCents ?? 0) },
    { label: "AI jobs", value: fmtNum(jobs) },
    { label: "Failed jobs", value: `${fmtNum(failed)} (${jobs ? Math.round((failed / jobs) * 100) : 0}%)` },
    { label: "Credits spent", value: fmtNum(-(spent._sum.amount ?? 0)) },
  ];

  return (
    <div className="space-y-6">
      <ImageProviderTest />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="eyebrow">{s.label}</p>
            <p className="mt-1 font-serif text-[28px] leading-none font-semibold text-ink">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="card max-h-[70vh] overflow-auto p-0">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10 bg-surface-active text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
            <tr><th className="p-3">Job type</th><th className="p-3 text-right">Count</th><th className="p-3 text-right">Credits charged</th></tr>
          </thead>
          <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-surface-soft">
            {byType.map((r) => (
              <tr key={r.type}>
                <td className="p-3">{jobLabel(r.type)}</td>
                <td className="p-3 text-right">{fmtNum(r._count._all)}</td>
                <td className="p-3 text-right">{fmtNum(r._sum.cost ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

async function Users({ q }: { q: string }) {
  const users = await db.user.findMany({
    where: q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : undefined,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { _count: { select: { books: true, jobs: true } } },
  });
  return (
    <div className="space-y-4">
      <form className="flex gap-2">
        <input type="hidden" name="tab" value="users" />
        <input name="q" defaultValue={q} placeholder="Search email or name" className="input max-w-sm" />
        <button className="btn-outline">Search</button>
      </form>
      <div className="space-y-3">
        {users.map((u) => (
          <div key={u.id} className="card flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <p className="truncate font-semibold">
                {u.email} {u.role === "ADMIN" && <span className="badge ml-1 bg-ink text-white">admin</span>}
              </p>
              <p className="text-xs text-ink-soft">
                {u.name || "—"} · plan: {u.plan} · {u._count.books} books · {u._count.jobs} jobs · joined {fmtDate(u.createdAt)}
              </p>
              <p className="mt-1 text-sm">
                <b>{fmtNum(u.credits)}</b> credits <span className="text-ink-soft">(plan {fmtNum(u.planCredits)} + top-up {fmtNum(u.topupCredits)})</span>
              </p>
            </div>
            <AdjustCredits userId={u.id} />
          </div>
        ))}
        {users.length === 0 && <p className="muted">No users found.</p>}
      </div>
    </div>
  );
}

async function Jobs() {
  const jobs = await db.job.findMany({ orderBy: { createdAt: "desc" }, take: 150, include: { user: { select: { email: true } } } });
  return (
    <div className="card max-h-[70vh] overflow-auto p-0">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="sticky top-0 z-10 bg-surface-active text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
          <tr><th className="p-3">When</th><th className="p-3">User</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3">Provider</th><th className="p-3 text-right">Cost</th></tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-surface-soft">
          {jobs.map((j) => (
            <tr key={j.id} title={j.error ?? ""}>
              <td className="p-3 whitespace-nowrap">{fmtDate(j.createdAt)}</td>
              <td className="max-w-[200px] truncate p-3">{j.user.email}</td>
              <td className="p-3">{jobLabel(j.type)}</td>
              <td className="p-3">
                <StatusBadge status={j.status} refunded={j.refunded} />
                {j.error && (
                  <details className="mt-1 max-w-[320px] text-xs text-danger">
                    <summary className="cursor-pointer truncate">{j.error.split("\n")[0]}</summary>
                    <pre className="mt-1 whitespace-pre-wrap break-words">{j.error}</pre>
                  </details>
                )}
              </td>
              <td className="p-3">{j.provider ?? "—"}</td>
              <td className="p-3 text-right">{j.cost}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Payments() {
  const payments = await db.payment.findMany({ orderBy: { createdAt: "desc" }, take: 150, include: { user: { select: { email: true } } } });
  return (
    <div className="card max-h-[70vh] overflow-auto p-0">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="sticky top-0 z-10 bg-surface-active text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
          <tr><th className="p-3">When</th><th className="p-3">User</th><th className="p-3">Kind</th><th className="p-3">Product</th><th className="p-3 text-right">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-surface-soft">
          {payments.length === 0 && <tr><td className="p-4 muted" colSpan={5}>No payments yet.</td></tr>}
          {payments.map((p) => (
            <tr key={p.id}>
              <td className="p-3 whitespace-nowrap">{fmtDate(p.createdAt)}</td>
              <td className="max-w-[200px] truncate p-3">{p.user.email}</td>
              <td className="p-3">{p.kind} {p.fake && <span className="badge bg-paper text-ink-soft">fake</span>}</td>
              <td className="p-3">{p.productId}</td>
              <td className="p-3 text-right font-semibold">{fmtMoney(p.amountCents, p.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function Invites() {
  const invites = await db.inviteCode.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
  const mode = signupMode();
  return (
    <div className="space-y-4">
      <p className={`rounded-lg p-3 text-sm ${mode === "invite" ? "bg-success-bg text-success" : "bg-gold-soft"}`}>
        Sign-up mode: <b>{mode}</b>.{" "}
        {mode === "invite"
          ? "New users need one of these codes to sign up."
          : 'Anyone can sign up. Set SIGNUP_MODE="invite" in the environment variables to require a code.'}
      </p>
      <CreateInvite />
      <div className="card max-h-[70vh] overflow-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="sticky top-0 z-10 bg-surface-active text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
            <tr><th className="p-3">Code</th><th className="p-3">Used</th><th className="p-3">Note</th><th className="p-3">Created</th><th className="p-3"></th></tr>
          </thead>
          <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-surface-soft">
            {invites.length === 0 && <tr><td className="p-4 muted" colSpan={5}>No invite codes yet.</td></tr>}
            {invites.map((i) => (
              <tr key={i.id} className={i.active ? "" : "opacity-50"}>
                <td className="p-3 font-mono font-semibold">{i.code}</td>
                <td className="p-3">{i.uses} / {i.maxUses}</td>
                <td className="p-3">{i.note || "—"}</td>
                <td className="p-3 whitespace-nowrap">{fmtDate(i.createdAt)}</td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <CopyLink code={i.code} />
                    <ToggleInvite id={i.id} active={i.active} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Chapters whose text ends mid-sentence (e.g. cut off by the AI's token limit before this was detected). */
async function ContentCheck() {
  const chapters = await db.chapter.findMany({
    where: { NOT: { content: "" } },
    select: { id: true, number: true, title: true, content: true, updatedAt: true, book: { select: { id: true, title: true, user: { select: { email: true } } } } },
    orderBy: { updatedAt: "desc" },
    take: 5000,
  });
  const bad = chapters.filter((c) => !isCompleteChapter(c.content));
  const limits = dailyLimits();
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">
        Checked the {fmtNum(chapters.length)} most recently changed written chapters. <b>{fmtNum(bad.length)}</b> end mid-sentence.
        The owner can open the chapter and regenerate it (or fix the last sentence and save). Daily limits now: {limits.perUserJobs} AI jobs per user,
        {" "}{fmtNum(limits.globalCredits)} credits of AI work for all users together.
      </p>
      <div className="card max-h-[70vh] overflow-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="sticky top-0 z-10 bg-surface-active text-left text-[12px] tracking-[0.06em] text-text-muted uppercase">
            <tr><th className="p-3">Book</th><th className="p-3">Chapter</th><th className="p-3">Owner</th><th className="p-3">Ends with</th></tr>
          </thead>
          <tbody className="divide-y divide-border [&>tr:nth-child(even)]:bg-surface-soft">
            {bad.length === 0 && <tr><td className="p-4 muted" colSpan={4}>All chapters end with a complete sentence</td></tr>}
            {bad.map((c) => (
              <tr key={c.id}>
                <td className="p-3">{c.book.title}</td>
                <td className="p-3">{c.number}. {c.title}</td>
                <td className="max-w-[200px] truncate p-3">{c.book.user.email}</td>
                <td className="p-3 font-mono text-xs text-danger">{chapterEnding(c.content)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
