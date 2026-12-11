import Link from "next/link";
import { BookOpen, FileUp, Plus } from "lucide-react";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { audienceLabel, unitWords } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { bookStatuses, STATUS_TONE } from "@/lib/book-status";
import { BookCover } from "@/components/ui/BookCover";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">My books</h1>
          <p className="muted">Ghostwriting, marketing and export for each book.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/services/start?service=import" className="btn-secondary">
            <FileUp size={17} strokeWidth={1.8} aria-hidden /> Import manuscript
          </Link>
          <Link href="/books/new" className="btn-primary">
            <Plus size={17} strokeWidth={2} aria-hidden /> New book
          </Link>
        </div>
      </div>

      {books.length === 0 ? (
        <EmptyState
          icon={<BookOpen size={22} strokeWidth={1.8} />}
          title="You haven't started a book yet."
          text="Start from an idea, or import a manuscript you already wrote."
          action={
            <Link href="/books/new" className="btn-primary">
              Start your first book
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => {
            const st = statuses.get(b.id)!;
            return (
              <Link key={b.id} href={`/books/${b.id}`} className="card flex gap-4 transition-colors hover:border-gold-soft-border">
                <BookCover id={b.id} title={b.title} author={b.authorName} src={b.coverFileId ? fileUrl(b.coverFileId) : null} width={88} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <Badge tone={STATUS_TONE[st.tone]} className="self-start">
                    {st.label}
                  </Badge>
                  <p className="mt-2 font-serif text-[19px] leading-snug font-semibold text-ink">{b.title}</p>
                  <p className="meta">
                    {b.genre} · for {audienceLabel(b.audience)}
                  </p>
                  <p className="mt-2 line-clamp-2 text-[14px] text-text-muted">{b.idea}</p>
                  <p className="meta mt-auto pt-3">
                    {b._count.chapters} {unitWords(b).many} · updated {fmtDate(b.updatedAt)}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
