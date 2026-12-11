import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata: Metadata = { title: "Search" };

/** Search the user's own books (title, genre, idea) and chapters (title, text). */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const user = await pageUser();
  const { q: raw } = await searchParams;
  const q = (typeof raw === "string" ? raw : "").trim().slice(0, 100);
  const contains = { contains: q, mode: "insensitive" as const };
  const [books, chapters] = q
    ? await Promise.all([
        db.book.findMany({ where: { userId: user.id, OR: [{ title: contains }, { genre: contains }, { idea: contains }] }, take: 20, orderBy: { updatedAt: "desc" } }),
        db.chapter.findMany({
          where: { book: { userId: user.id }, OR: [{ title: contains }, { content: contains }] },
          take: 30,
          orderBy: { updatedAt: "desc" },
          select: { id: true, number: true, title: true, content: true, bookId: true, book: { select: { title: true } } },
        }),
      ])
    : [[], []];

  /** A short piece of the chapter text around the match. */
  const snippet = (text: string) => {
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return text.slice(0, 140).replace(/\s+/g, " ");
    return `…${text.slice(Math.max(0, i - 60), i + 90).replace(/\s+/g, " ")}…`;
  };

  return (
    <div className="space-y-6">
      <h1 className="h1">Search</h1>
      <form action="/search" role="search" className="relative max-w-xl">
        <label htmlFor="search-page" className="sr-only">
          Search books and chapters
        </label>
        <Search size={18} strokeWidth={1.8} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-text-muted" aria-hidden />
        <input id="search-page" name="q" type="search" defaultValue={q} autoFocus placeholder="Search books and chapters" className="input pl-10" />
      </form>

      {!q ? null : books.length === 0 && chapters.length === 0 ? (
        <EmptyState title={`Nothing found for “${q}”`} text="Try another word, or check the spelling." />
      ) : (
        <>
          {books.length > 0 && (
            <section className="card">
              <h2 className="h2">Books</h2>
              <ul className="mt-3 divide-y divide-border">
                {books.map((b) => (
                  <li key={b.id}>
                    <Link href={`/books/${b.id}`} className="block rounded-lg px-2 py-3 hover:bg-surface-soft">
                      <span className="block font-semibold text-ink">{b.title}</span>
                      <span className="meta">{b.genre}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {chapters.length > 0 && (
            <section className="card">
              <h2 className="h2">Chapters</h2>
              <ul className="mt-3 divide-y divide-border">
                {chapters.map((c) => (
                  <li key={c.id}>
                    <Link href={`/books/${c.bookId}/chapters/${c.id}`} className="block rounded-lg px-2 py-3 hover:bg-surface-soft">
                      <span className="block font-semibold text-ink">
                        {c.book.title} · {c.number}. {c.title}
                      </span>
                      <span className="meta line-clamp-2">{snippet(c.content)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
