import Link from "next/link";
import { Star } from "lucide-react";
import { fmtNum } from "@/lib/format";

/** "★ 1,199 credits" — links to Plans & credits. */
export function CreditPill({ credits, className = "" }: { credits: number; className?: string }) {
  return (
    <Link
      href="/pricing"
      title="Your credits — Plans & credits"
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border border-gold-soft-border bg-gold-soft px-3 text-[13px] font-semibold whitespace-nowrap text-gold-soft-text hover:brightness-[.98] ${className}`}
    >
      <Star size={15} strokeWidth={1.8} className="fill-gold-strong text-gold-strong" aria-hidden />
      {fmtNum(credits)} credits
    </Link>
  );
}
