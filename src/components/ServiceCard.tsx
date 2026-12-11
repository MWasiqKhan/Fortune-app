import Link from "next/link";

/** Service card: gold uppercase tag, name, one-line description, price at the bottom. */
export function ServiceCard({ tag, name, text, price, href }: { tag: string; name: string; text: string; price: string; href: string }) {
  return (
    <Link href={href} className="flex h-full flex-col rounded-[16px] border border-border bg-surface p-5 transition-colors hover:border-gold-soft-border hover:bg-surface-soft">
      <span className="eyebrow">{tag}</span>
      <span className="mt-1.5 text-[16px] font-semibold text-ink">{name}</span>
      <span className="mt-1 text-[14px] text-text-muted">{text}</span>
      <span className="mt-auto pt-4 text-[13px] font-medium text-text">{price}</span>
    </Link>
  );
}
