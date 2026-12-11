import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS, isPictureBook, unitWords } from "@/lib/config";
import { ChapterEditor } from "./ChapterEditor";
import { ChevronLeft, ChevronRight, PenLine } from "lucide-react";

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {chapter.content.trim() && (
          <Link href={`/editing?chapter=${chapter.id}`} className="btn-secondary btn-sm">
            <PenLine size={16} strokeWidth={1.8} aria-hidden /> Edit with AI
          </Link>
        )}
        {prev && (
          <Link href={`/books/${id}/chapters/${prev.id}`} className="btn-secondary btn-sm" aria-label={`Previous: ${isPictureBook(chapter.book) ? "page" : "chapter"} ${prev.number}`}>
            <ChevronLeft size={16} strokeWidth={1.8} aria-hidden /> {isPictureBook(chapter.book) ? "Page" : "Ch."} {prev.number}
          </Link>
        )}
        {next && (
          <Link href={`/books/${id}/chapters/${next.id}`} className="btn-secondary btn-sm" aria-label={`Next: ${isPictureBook(chapter.book) ? "page" : "chapter"} ${next.number}`}>
            {isPictureBook(chapter.book) ? "Page" : "Ch."} {next.number} <ChevronRight size={16} strokeWidth={1.8} aria-hidden />
          </Link>
        )}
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
