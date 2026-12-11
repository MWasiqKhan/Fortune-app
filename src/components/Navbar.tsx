import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { fmtNum } from "@/lib/format";
import { LogoutButton } from "./LogoutButton";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

export function Navbar({ user }: { user: CurrentUser | null }) {
  const links = user
    ? [
        { href: "/dashboard", label: "Dashboard" },
        { href: "/books", label: "My Books" },
        { href: "/services", label: "Services" },
        { href: "/editing", label: "Editing" },
        { href: "/illustrations", label: "Illustrations" },
        { href: "/pricing", label: "Pricing" },
        ...(user.role === "ADMIN" ? [{ href: "/admin", label: "Admin" }] : []),
      ]
    : [{ href: "/pricing", label: "Pricing" }];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-2 font-serif text-lg font-bold">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-gold-text">F</span>
          <span className="flex flex-col leading-tight">
            <span className="text-base sm:text-lg">{APP_NAME}</span>
            <span className="hidden font-sans text-[11px] font-normal tracking-wide text-ink-soft italic min-[380px]:block">{APP_TAGLINE}</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-paper hover:text-ink">
              {l.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link href="/pricing" className="badge bg-gold-soft px-3 py-1.5 text-sm text-ink" title="Your credits">
                ✦ {fmtNum(user.credits)} credits
              </Link>
              <span className="hidden md:inline">
                <LogoutButton />
              </span>
            </>
          ) : (
            <>
              <Link href="/login" className="btn-outline py-2">Log in</Link>
              <Link href="/signup" className="btn-primary py-2">Sign up</Link>
            </>
          )}

          {user && (
            <details className="relative md:hidden">
              <summary className="btn-outline cursor-pointer list-none px-3 py-2" aria-label="Menu">☰</summary>
              <div className="absolute right-0 mt-2 w-48 rounded-xl border border-line bg-white p-2 shadow-lg">
                {links.map((l) => (
                  <Link key={l.href} href={l.href} className="block rounded-lg px-3 py-2 text-sm hover:bg-paper">
                    {l.label}
                  </Link>
                ))}
                <div className="mt-1 border-t border-line pt-2">
                  <LogoutButton />
                </div>
              </div>
            </details>
          )}
        </div>
      </div>
    </header>
  );
}
