import Link from "next/link";
import { LogoLockup } from "./Logo";

/** Header for visitors who are not logged in. */
export function PublicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between gap-3 px-4 md:px-10">
        <LogoLockup href="/" />
        <nav aria-label="Main" className="flex items-center gap-2">
          <Link href="/pricing" className="btn-ghost hidden sm:inline-flex">
            Pricing
          </Link>
          <Link href="/login" className="btn-secondary">
            Log in
          </Link>
          <Link href="/signup" className="btn-primary hidden min-[400px]:inline-flex">
            Sign up
          </Link>
        </nav>
      </div>
    </header>
  );
}
