import Link from "next/link";
import { APP_NAME, APP_TAGLINE } from "@/lib/brand";

/** Square ink tile with a gold "F" in Fraunces. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.55 }}
      className="grid shrink-0 place-items-center rounded-[10px] bg-ink font-serif leading-none font-semibold text-gold"
    >
      F
    </span>
  );
}

/** Logo lockup: mark + "Fortune Studio" + "by Fortune Publishers". */
export function LogoLockup({ href = "/", compact }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-3" aria-label={`${APP_NAME} home`}>
      <LogoMark />
      {!compact && (
        <span className="flex flex-col leading-tight">
          <span className="font-serif text-[20px] font-semibold text-ink">{APP_NAME}</span>
          <span className="text-[12px] text-text-muted italic">{APP_TAGLINE}</span>
        </span>
      )}
    </Link>
  );
}
