"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";
import { fmtNum } from "@/lib/format";
import { ProgressBar } from "../ui/ProgressBar";
import { LogoLockup, LogoMark } from "./Logo";
import { ADMIN_NAV, isBookPage, NAV, type NavItem } from "./nav";
import { UserMenu } from "./UserMenu";

export type ShellUser = { name: string; email: string; isAdmin: boolean; credits: number; planName: string; monthlyCredits: number };

/**
 * Left sidebar (desktop). 248px with labels; on book pages it collapses to 88px icons so the work has room.
 */
export function Sidebar({ user }: { user: ShellUser }) {
  const path = usePathname();
  const collapsed = isBookPage(path);
  const items: NavItem[] = user.isAdmin ? [...NAV, ADMIN_NAV] : NAV;

  return (
    <aside
      className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto border-r border-border bg-surface md:flex ${collapsed ? "w-[88px] items-center px-3 py-5" : "w-[248px] px-4 py-5"}`}
    >
      {collapsed ? (
        <Link href="/dashboard" aria-label="Fortune Studio home">
          <LogoMark />
        </Link>
      ) : (
        <div className="px-1">
          <LogoLockup href="/dashboard" />
        </div>
      )}

      <Link
        href="/books/new"
        className={`btn-primary mt-6 ${collapsed ? "h-11 w-11 px-0" : "w-full"}`}
        aria-label={collapsed ? "New book" : undefined}
        title={collapsed ? "New book" : undefined}
      >
        <Plus size={18} strokeWidth={2} aria-hidden />
        {!collapsed && "New book"}
      </Link>

      <nav aria-label="Main" className="mt-6 flex w-full flex-col gap-1">
        {items.map((item) => {
          const active = item.match(path);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              aria-label={collapsed ? item.label : undefined}
              title={collapsed ? item.label : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-[10px] text-[15px] transition-colors ${collapsed ? "justify-center" : "px-3"} ${
                active ? "bg-surface-active font-semibold text-ink" : "text-text-muted hover:bg-surface-soft hover:text-ink"
              } ${item === ADMIN_NAV ? "mt-3 border-t border-border pt-3" : ""}`}
            >
              <Icon size={20} strokeWidth={1.8} aria-hidden />
              {!collapsed && item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto w-full space-y-3">
        {!collapsed && (
          <Link href="/pricing" className="block rounded-[14px] border border-border bg-surface-soft p-3 hover:border-gold-soft-border">
            <span className="eyebrow">{user.planName} plan</span>
            <span className="mt-1 block text-[13px] text-text">
              {user.monthlyCredits > 0 ? (
                <>
                  <b>{fmtNum(user.credits)}</b> of {fmtNum(user.monthlyCredits)} credits left
                </>
              ) : (
                <>
                  <b>{fmtNum(user.credits)}</b> credits left
                </>
              )}
            </span>
            {user.monthlyCredits > 0 && <ProgressBar className="mt-2" value={user.credits} max={user.monthlyCredits} label="Credits left this month" />}
          </Link>
        )}
        <UserMenu name={user.name} email={user.email} collapsed={collapsed} />
      </div>
    </aside>
  );
}
