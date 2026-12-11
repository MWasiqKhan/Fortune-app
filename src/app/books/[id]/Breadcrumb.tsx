"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

const PAGES: [RegExp, string][] = [
  [/\/chapters\//, "Chapter editor"],
  [/\/cover/, "Cover"],
  [/\/illustrations/, "Illustrations"],
  [/\/audiobook/, "Audiobook"],
  [/\/publish/, "Publish"],
  [/\/manuscript/, "Manuscript & format"],
  [/\/marketing/, "Marketing kit"],
];

/** "My books / <Book title> / <Page>" for every book-level page. */
export function Breadcrumb({ bookId, title }: { bookId: string; title: string }) {
  const path = usePathname();
  const page = PAGES.find(([re]) => re.test(path))?.[1];
  const sep = <ChevronRight size={14} strokeWidth={1.8} className="shrink-0 text-text-muted" aria-hidden />;
  return (
    <nav aria-label="Breadcrumb" className="mb-5 flex min-w-0 items-center gap-1.5 text-[13px] text-text-muted">
      <Link href="/books" className="shrink-0 hover:text-ink hover:underline">
        My books
      </Link>
      {sep}
      {page ? (
        <Link href={`/books/${bookId}`} className="truncate hover:text-ink hover:underline">
          {title}
        </Link>
      ) : (
        <span aria-current="page" className="truncate font-medium text-ink">
          {title}
        </span>
      )}
      {page && (
        <>
          {sep}
          <span aria-current="page" className="shrink-0 font-medium text-ink">
            {page}
          </span>
        </>
      )}
    </nav>
  );
}
