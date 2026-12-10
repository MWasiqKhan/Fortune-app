import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { COVER_STYLES, CREDIT_COSTS } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { CoverStudio } from "./CoverStudio";

export default async function CoverPage({ params }: PageProps<"/books/[id]/cover">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      files: { where: { kind: "cover_art" }, orderBy: { createdAt: "desc" }, take: 12 },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!book) notFound();
  const settings = readSettings(book.settings);
  const blurb = (book.marketingKits[0]?.data as { blurb?: string } | undefined)?.blurb ?? "";

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/books/${book.id}`} className="text-sm text-ink-soft hover:underline">← {book.title}</Link>
        <h1 className="h1 mt-2">Cover studio</h1>
        <p className="muted">Pick artwork (AI or your own picture), add your title and name, then save. Used for the ebook, the paperback and the audiobook.</p>
      </div>
      <CoverStudio
        bookId={book.id}
        book={{ title: book.title, subtitle: book.subtitle, author: book.authorName || user.name || "" }}
        art={book.files.map((f) => {
          const meta = (f.meta ?? {}) as { source?: string; mode?: string };
          return { id: f.id, url: fileUrl(f.id), source: meta.source ?? "ai", mode: meta.mode ?? (meta.source === "upload" ? "upload" : "art") };
        })}
        currentCoverUrl={book.coverFileId ? fileUrl(book.coverFileId) : null}
        styles={COVER_STYLES.map((s) => ({ id: s.id, label: s.label }))}
        aiCost={CREDIT_COSTS["design.cover"]}
        back={{ coverColor: settings.coverColor, coverTextColor: settings.coverTextColor, backCoverText: settings.backCoverText, blurb }}
      />
    </div>
  );
}
