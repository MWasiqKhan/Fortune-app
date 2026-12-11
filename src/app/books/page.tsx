import Link from "next/link";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { audienceLabel } from "@/lib/config";
import { bookStatuses, STATUS_CLASS } from "@/lib/book-status";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "My books" };

export default async function BooksPage() {
  const user = await pageUser();
  const books = await db.book.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { chapters: true } } },
  });
  const statuses = await bookStatuses(books.map((b) => b.id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h1">My books</h1>
          <p className="muted">Ghostwriting, marketing and export for each book.</p>
        </div>
        <Link href="/books/new" className="btn-primary">+ New book</Link>
      </div>

      {books.length === 0 ? (
        <div className="card py-12 text-center">
          <p className="text-4xl">📚</p>
          <p className="mt-3 font-semibold">You haven&apos;t started a book yet.</p>
          <Link href="/books/new" className="btn-gold mt-4">Start your first book</Link>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => (
            <Link key={b.id} href={`/books/${b.id}`} className="card flex flex-col hover:border-gold">
              <span className={`badge self-start ${STATUS_CLASS[statuses.get(b.id)!.tone]}`}>{statuses.get(b.id)!.label}</span>
              <p className="mt-2 font-serif text-xl font-bold">{b.title}</p>
              <p className="muted">{b.genre} · for {audienceLabel(b.audience)}</p>
              <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{b.idea}</p>
              <p className="mt-auto pt-3 text-xs text-ink-soft">{b._count.chapters} chapters · updated {fmtDate(b.updatedAt)}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
