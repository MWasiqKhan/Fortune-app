import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS, isPictureBook, unitWords } from "@/lib/config";
import { ChapterEditor } from "./ChapterEditor";

export default async function ChapterPage({ params }: PageProps<"/books/[id]/chapters/[chapterId]">) {
  const user = await pageUser();
  const { id, chapterId } = await params;
  const chapter = await db.chapter.findFirst({ where: { id: chapterId, bookId: id, book: { userId: user.id } }, include: { book: true } });
  if (!chapter) notFound();

  const siblings = await db.chapter.findMany({ where: { bookId: id }, orderBy: { number: "asc" }, select: { id: true, number: true } });
  const idx = siblings.findIndex((s) => s.id === chapter.id);
  const prev = siblings[idx - 1];
  const next = siblings[idx + 1];

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <Link href={`/books/${id}`} className="text-ink-soft hover:underline">← {chapter.book.title}</Link>
        <div className="flex gap-2">
          {chapter.content.trim() && <Link href={`/editing?chapter=${chapter.id}`} className="btn-outline py-1.5">🔍 Edit with AI</Link>}
          {prev && <Link href={`/books/${id}/chapters/${prev.id}`} className="btn-outline py-1.5">← {isPictureBook(chapter.book) ? "Page" : "Ch."} {prev.number}</Link>}
          {next && <Link href={`/books/${id}/chapters/${next.id}`} className="btn-outline py-1.5">{isPictureBook(chapter.book) ? "Page" : "Ch."} {next.number} →</Link>}
        </div>
      </div>
      <ChapterEditor
        unit={unitWords(chapter.book)}
        key={chapter.id}
        chapter={{ id: chapter.id, number: chapter.number, title: chapter.title, summary: chapter.summary, content: chapter.content }}
        cost={CREDIT_COSTS["ghostwriting.chapter"]}
      />
    </div>
  );
}
