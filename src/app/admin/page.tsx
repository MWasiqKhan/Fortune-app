import Link from "next/link";
import { db } from "@/lib/db";
import { pageAdmin } from "@/lib/auth";
import { daysAgo, fmtDate, fmtMoney, fmtNum, jobLabel } from "@/lib/format";
import { StatusBadge } from "@/components/StatusBadge";
import { AdjustCredits } from "./AdjustCredits";

const TABS = ["overview", "users", "jobs", "payments"] as const;

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  await pageAdmin();
  const sp = await searchParams;
  const tab = TABS.includes(sp.tab as (typeof TABS)[number]) ? (sp.tab as (typeof TABS)[number]) : "overview";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  return (
    <div className="space-y-6">
      <h1 className="h1">Admin</h1>
      <nav className="flex gap-2 overflow-x-auto">
        {TABS.map((t) => (
          <Link key={t} href={`/admin?tab=${t}`} className={`${tab === t ? "btn-primary" : "btn-outline"} capitalize`}>
            {t}
          </Link>
        ))}
      </nav>
      {tab === "overview" && <Overview />}
      {tab === "users" && <Users q={q} />}
      {tab === "jobs" && <Jobs />}
      {tab === "payments" && <Payments />}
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
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="text-xs text-ink-soft">{s.label}</p>
            <p className="mt-1 text-2xl font-bold">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-paper text-left text-xs text-ink-soft">
            <tr><th className="p-3">Job type</th><th className="p-3 text-right">Count</th><th className="p-3 text-right">Credits charged</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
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
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="bg-paper text-left text-xs text-ink-soft">
          <tr><th className="p-3">When</th><th className="p-3">User</th><th className="p-3">Type</th><th className="p-3">Status</th><th className="p-3">Provider</th><th className="p-3 text-right">Cost</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {jobs.map((j) => (
            <tr key={j.id} title={j.error ?? ""}>
              <td className="p-3 whitespace-nowrap">{fmtDate(j.createdAt)}</td>
              <td className="max-w-[200px] truncate p-3">{j.user.email}</td>
              <td className="p-3">{jobLabel(j.type)}</td>
              <td className="p-3">
                <StatusBadge status={j.status} refunded={j.refunded} />
                {j.error && <p className="mt-1 max-w-[260px] truncate text-xs text-red-700">{j.error}</p>}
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
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-paper text-left text-xs text-ink-soft">
          <tr><th className="p-3">When</th><th className="p-3">User</th><th className="p-3">Kind</th><th className="p-3">Product</th><th className="p-3 text-right">Amount</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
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
