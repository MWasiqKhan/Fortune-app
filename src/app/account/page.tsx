import type { Metadata } from "next";
import Link from "next/link";
import { pageUser } from "@/lib/auth";
import { getPlan } from "@/lib/config";
import { fmtDate, fmtNum } from "@/lib/format";
import { Badge } from "@/components/ui/Badge";

export const metadata: Metadata = { title: "Account" };

/** The user's account: name, email, plan and credits (read-only), with links to billing and history. */
export default async function AccountPage() {
  const user = await pageUser();
  const plan = getPlan(user.plan);
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2 py-3">
      <dt className="text-[14px] text-text-muted">{label}</dt>
      <dd className="text-[15px] font-medium text-ink">{value}</dd>
    </div>
  );
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="h1">Account</h1>
      <section className="card">
        <h2 className="h2">Profile</h2>
        <dl className="mt-2 divide-y divide-border">
          {row("Name", user.name || "—")}
          {row("Email", user.email)}
          {row("Member since", fmtDate(user.createdAt))}
          {user.role === "ADMIN" && row("Role", <Badge tone="info">Admin</Badge>)}
        </dl>
      </section>
      <section className="card">
        <h2 className="h2">Plan & credits</h2>
        <dl className="mt-2 divide-y divide-border">
          {row("Plan", plan.name)}
          {row("Credits", `${fmtNum(user.credits)} (${fmtNum(user.planCredits)} plan · ${fmtNum(user.topupCredits)} top-up)`)}
          {user.planRenewsAt && row("Renews", fmtDate(user.planRenewsAt))}
        </dl>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/pricing" className="btn-primary">
            Billing — plans & credits
          </Link>
          <Link href="/dashboard#credits" className="btn-secondary">
            Credit history
          </Link>
        </div>
      </section>
    </div>
  );
}
