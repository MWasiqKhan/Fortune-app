import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS, illustrationStyle } from "@/lib/config";

export const metadata: Metadata = { title: "Illustrations" };

/** Standalone entry: pick a book to illustrate. */
export default async function IllustrationsHome() {
  const user = await pageUser();
  const books = await db.book.findMany({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { illustrations: true, illustrationCharacters: true, chapters: true } } },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Illustrations</h1>
        <p className="muted">
          Pictures for your book in one art style, with main characters that look the same in every picture. Character reference{" "}
          {CREDIT_COSTS["illustration.character"]} credits · picture {CREDIT_COSTS["illustration.draft"]} (draft) or {CREDIT_COSTS["illustration.final"]}{" "}
          (final) credits.
        </p>
      </div>
      {books.length === 0 ? (
        <div className="card text-center muted">
          You have no books yet. <Link href="/books/new" className="font-semibold text-ink underline">Create a book</Link> first.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => (
            <Link key={b.id} href={`/books/${b.id}/illustrations`} className="card hover:border-gold">
              <p className="font-serif text-[20px] font-semibold">{b.title}</p>
              <p className="muted">
                {b.illustrationStyle ? illustrationStyle(b.illustrationStyle).label : "No style chosen yet"} · {b._count.illustrationCharacters} characters ·{" "}
                {b._count.illustrations} pictures
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
