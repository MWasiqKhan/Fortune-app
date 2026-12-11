"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronsUpDown, CreditCard, LogOut, UserRound } from "lucide-react";

export const initials = (name: string, email: string) =>
  (name.trim() || email)
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** User row at the bottom of the sidebar, with a menu: Account, Billing, Log out. */
export function UserMenu({ name, email, collapsed }: { name: string; email: string; collapsed?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const item = "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-[14px] font-medium text-text hover:bg-surface-active";
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={collapsed ? `Account menu for ${name || email}` : undefined}
        className={`flex min-h-12 w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-active ${collapsed ? "justify-center" : ""}`}
      >
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-[13px] font-semibold text-on-ink">{initials(name, email)}</span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-semibold text-ink">{name || email}</span>
              <span className="block text-[12px] text-text-muted">Account</span>
            </span>
            <ChevronsUpDown size={16} strokeWidth={1.8} className="text-text-muted" aria-hidden />
          </>
        )}
      </button>
      {open && (
        <div role="menu" className={`absolute bottom-full z-40 mb-2 w-56 rounded-xl border border-border bg-surface p-1.5 shadow-pop ${collapsed ? "left-0" : "inset-x-0"}`}>
          <Link role="menuitem" href="/account" className={item} onClick={() => setOpen(false)}>
            <UserRound size={18} strokeWidth={1.8} aria-hidden /> Account
          </Link>
          <Link role="menuitem" href="/pricing" className={item} onClick={() => setOpen(false)}>
            <CreditCard size={18} strokeWidth={1.8} aria-hidden /> Billing
          </Link>
          <button role="menuitem" type="button" className={item} onClick={logout}>
            <LogOut size={18} strokeWidth={1.8} aria-hidden /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
