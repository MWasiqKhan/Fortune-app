import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS, ILLUSTRATION_PLACEMENTS, ILLUSTRATION_STYLES } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { readStoryBible } from "@/lib/story-bible";
import { IllustrationStudio } from "./IllustrationStudio";

export const metadata: Metadata = { title: "Illustrations" };

export default async function IllustrationsPage({ params }: PageProps<"/books/[id]/illustrations">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      chapters: { orderBy: { number: "asc" }, select: { id: true, number: true, title: true, content: true } },
      illustrations: { orderBy: { order: "asc" } },
      illustrationCharacters: { orderBy: { createdAt: "asc" } },
      files: { where: { kind: "illustration" }, orderBy: { createdAt: "desc" }, select: { id: true, meta: true, createdAt: true } },
    },
  });
  if (!book) notFound();

  // Every generated version of each scene (newest first)
  const versions = new Map<string, { id: string; url: string; quality: string; createdAt: string }[]>();
  for (const f of book.files) {
    const meta = (f.meta ?? {}) as { illustrationId?: string; quality?: string };
    if (!meta.illustrationId) continue;
    const list = versions.get(meta.illustrationId) ?? [];
    list.push({ id: f.id, url: fileUrl(f.id), quality: meta.quality ?? "final", createdAt: f.createdAt.toISOString() });
    versions.set(meta.illustrationId, list);
  }
  const cast = book.illustrationCharacters.map((c) => ({ id: c.id, name: c.name, description: c.description, refUrl: c.refFileId ? fileUrl(c.refFileId) : null }));
  const bibleNames = (readStoryBible(book.storyBible)?.characters ?? []).map((c) => c.name).filter((n) => !cast.some((c) => c.name.toLowerCase() === n.toLowerCase()));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href={`/books/${book.id}`} className="text-sm text-ink-soft hover:underline">← {book.title}</Link>
        <h1 className="h1 mt-2">Illustrations</h1>
        <p className="muted">
          Pick one art style, give your main characters a fixed look, then make one picture per chapter. Characters look the same in every picture
          because their reference images are used each time. Placed pictures go into your ebook and print book.
        </p>
      </div>
      <IllustrationStudio
        bookId={book.id}
        style={book.illustrationStyle}
        styles={ILLUSTRATION_STYLES.map((s) => ({ id: s.id, label: s.label }))}
        placements={Object.entries(ILLUSTRATION_PLACEMENTS).map(([id, label]) => ({ id, label }))}
        chapters={book.chapters.map((c) => ({ id: c.id, label: `${c.number}. ${c.title}`, written: Boolean(c.content.trim()) }))}
        cast={cast}
        bibleNames={bibleNames}
        scenes={book.illustrations.map((s) => ({
          id: s.id,
          title: s.title,
          description: s.description,
          chapterId: s.chapterId,
          characterIds: s.characterIds,
          placement: s.placement,
          currentFileId: s.currentFileId,
          versions: versions.get(s.id) ?? [],
        }))}
        costs={{
          character: CREDIT_COSTS["illustration.character"],
          draft: CREDIT_COSTS["illustration.draft"],
          final: CREDIT_COSTS["illustration.final"],
          scenes: CREDIT_COSTS["illustration.scenes"],
        }}
      />
    </div>
  );
}
