"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, CreditCard, House, ImageIcon, LayoutGrid, LogOut, MoreHorizontal, PenLine, Plus, ShieldCheck, UserRound, X } from "lucide-react";
import { CreditPill } from "../ui/CreditPill";
import { LogoMark } from "./Logo";
import type { ShellUser } from "./Sidebar";

/** Mobile (<768px): slim top bar (logo mark, credit pill, "+") and a bottom tab bar (Home, Books, Services, Credits, More). */
export function MobileNav({ user }: { user: ShellUser }) {
  const path = usePathname();
  const router = useRouter();
  const [more, setMore] = useState(false);

  const tabs = [
    { href: "/dashboard", label: "Home", icon: House, active: path === "/dashboard" },
    { href: "/books", label: "Books", icon: BookOpen, active: path.startsWith("/books") },
    { href: "/services", label: "Services", icon: LayoutGrid, active: path.startsWith("/services") },
    { href: "/pricing", label: "Credits", icon: CreditCard, active: path.startsWith("/pricing") },
  ];
  const moreLinks = [
    { href: "/illustrations", label: "Illustrations", icon: ImageIcon },
    { href: "/editing", label: "Editing studio", icon: PenLine },
    { href: "/account", label: "Account", icon: UserRound },
    ...(user.isAdmin ? [{ href: "/admin", label: "Admin", icon: ShieldCheck }] : []),
  ];

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-surface/95 px-4 backdrop-blur md:hidden">
        <Link href="/dashboard" aria-label="Fortune Studio home">
          <LogoMark size={34} />
        </Link>
        <div className="flex items-center gap-2">
          <CreditPill credits={user.credits} />
          <Link href="/books/new" aria-label="New book" className="btn-primary h-10 w-10 min-h-10 px-0">
            <Plus size={18} strokeWidth={2} aria-hidden />
          </Link>
        </div>
      </header>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.active ? "page" : undefined}
            className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${t.active ? "text-ink" : "text-text-muted"}`}
          >
            <t.icon size={20} strokeWidth={t.active ? 2.2 : 1.8} aria-hidden />
            {t.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => setMore(true)}
          aria-expanded={more}
          className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${more ? "text-ink" : "text-text-muted"}`}
        >
          <MoreHorizontal size={20} strokeWidth={1.8} aria-hidden />
          More
        </button>
      </nav>

      {more && (
        <div className="fixed inset-0 z-50 bg-ink/40 md:hidden" onClick={() => setMore(false)} role="presentation">
          <div role="dialog" aria-modal="true" aria-label="More" className="absolute inset-x-0 bottom-0 rounded-t-[18px] bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between">
              <p className="font-serif text-[18px] font-semibold text-ink">More</p>
              <button type="button" onClick={() => setMore(false)} aria-label="Close" className="grid h-11 w-11 place-items-center rounded-lg hover:bg-surface-active">
                <X size={20} strokeWidth={1.8} aria-hidden />
              </button>
            </div>
            {moreLinks.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setMore(false)} className="flex min-h-12 items-center gap-3 rounded-lg px-3 text-[15px] text-text hover:bg-surface-active">
                <l.icon size={20} strokeWidth={1.8} aria-hidden /> {l.label}
              </Link>
            ))}
            <button type="button" onClick={logout} className="flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] text-text hover:bg-surface-active">
              <LogOut size={20} strokeWidth={1.8} aria-hidden /> Log out
            </button>
          </div>
        </div>
      )}
    </>
  );
}
