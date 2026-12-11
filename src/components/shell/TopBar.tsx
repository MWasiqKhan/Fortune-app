import { Search } from "lucide-react";
import { CreditPill } from "../ui/CreditPill";

/** Top of the content area (desktop): search box + credit pill on the right. Pages show their own title below. */
export function TopBar({ credits }: { credits: number }) {
  return (
    <div className="hidden items-center justify-end gap-3 px-10 pt-6 md:flex">
      <form action="/search" role="search" className="relative w-full max-w-xs">
        <label htmlFor="global-search" className="sr-only">
          Search books and chapters
        </label>
        <Search size={17} strokeWidth={1.8} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted" aria-hidden />
        <input id="global-search" name="q" type="search" placeholder="Search books and chapters" className="input min-h-10 pl-9 text-[14px]" />
      </form>
      <CreditPill credits={credits} />
    </div>
  );
}
