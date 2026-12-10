import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { BOOK_FONTS, TRIM_SIZES } from "@/lib/config";
import { countWords } from "@/lib/services/editing";
import { fmtNum } from "@/lib/format";
import { ManuscriptForm } from "./ManuscriptForm";

export default async function ManuscriptPage({ params }: PageProps<"/books/[id]/manuscript">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({ where: { id, userId: user.id }, include: { chapters: { orderBy: { number: "asc" } } } });
  if (!book) notFound();
  const words = book.chapters.reduce((n, c) => n + countWords(c.content), 0);
  const written = book.chapters.filter((c) => c.content.trim()).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href={`/books/${book.id}`} className="text-sm text-ink-soft hover:underline">← {book.title}</Link>
        <h1 className="h1 mt-2">Manuscript & format</h1>
        <p className="muted">
          A manuscript is your chapters plus the pages around them (title page, copyright, dedication, about the author) in the size and font of a real
          book. Fill this in once — the publishing files are built from it.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card py-4">
          <p className="text-xs text-ink-soft">Chapters written</p>
          <p className="text-2xl font-bold">
            {written} / {book.chapters.length}
          </p>
        </div>
        <div className="card py-4">
          <p className="text-xs text-ink-soft">Total words</p>
          <p className="text-2xl font-bold">{fmtNum(words)}</p>
        </div>
        <div className="card py-4">
          <p className="text-xs text-ink-soft">Reading time</p>
          <p className="text-2xl font-bold">≈ {Math.max(1, Math.round(words / 250))} min</p>
        </div>
      </div>

      <ManuscriptForm
        bookId={book.id}
        words={words}
        initial={{ title: book.title, subtitle: book.subtitle, authorName: book.authorName || user.name || "", settings: readSettings(book.settings) }}
        trimSizes={Object.entries(TRIM_SIZES).map(([id, t]) => ({ id, label: t.label }))}
        fonts={Object.entries(BOOK_FONTS).map(([id, f]) => ({ id, label: f.label }))}
      />
    </div>
  );
}
