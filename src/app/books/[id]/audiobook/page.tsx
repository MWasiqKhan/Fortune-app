import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { CREDIT_COSTS, isPictureBook, NARRATOR_VOICES } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { audiobookNarrator, narrationCost, narrationSpeed, narrationText } from "@/lib/services/audiobook";
import { AudiobookStudio } from "./AudiobookStudio";

export default async function AudiobookPage({ params }: PageProps<"/books/[id]/audiobook">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      chapters: { where: { NOT: { content: "" } }, orderBy: { number: "asc" }, select: { id: true, number: true, title: true, content: true } },
      files: { where: { kind: "audio_chapter" } },
    },
  });
  if (!book) notFound();
  const settings = readSettings(book.settings);
  const [secondsPer1000, narrator] = await Promise.all([narrationSpeed(), audiobookNarrator(book)]);

  const chapters = book.chapters.map((c) => {
    const audio = book.files.find((f) => f.chapterId === c.id);
    const meta = (audio?.meta ?? {}) as { seconds?: number; voice?: string };
    return {
      id: c.id,
      number: c.number,
      title: c.title,
      minutes: Math.max(1, Math.round(c.content.trim().split(/\s+/).length / 155)), // narration ≈ 155 words/min
      cost: narrationCost(c, isPictureBook(book)),
      chars: narrationText(c, isPictureBook(book)).length,
      audio: audio ? { url: fileUrl(audio.id), download: fileUrl(audio.id, true), seconds: meta.seconds ?? 0, voice: meta.voice ?? "" } : null,
    };
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link href={`/books/${book.id}`} className="text-sm text-ink-soft hover:underline">← {book.title}</Link>
        <h1 className="h1 mt-2">Audiobook</h1>
        <p className="muted">
          An AI narrator reads each chapter and you get one MP3 per chapter. {CREDIT_COSTS["audiobook.per1000Chars"]} credits per 1,000 characters (at
          least {CREDIT_COSTS["audiobook.minPerChapter"]} per chapter) — you see the exact price before you start.
        </p>
      </div>

      {chapters.length === 0 ? (
        <div className="card text-center muted">Write at least one chapter first.</div>
      ) : (
        <AudiobookStudio
          bookId={book.id}
          chapters={chapters}
          voices={NARRATOR_VOICES.map((v) => ({ id: v.id, label: v.label }))}
          lockedVoice={narrator}
          defaultVoice={narrator ?? settings.narratorVoice}
          previewCost={CREDIT_COSTS["audiobook.preview"]}
          secondsPer1000Chars={secondsPer1000}
        />
      )}

      <section className="card space-y-2 text-sm">
        <h2 className="font-serif text-lg font-bold">Where can I publish an AI-narrated audiobook?</h2>
        <p className="text-ink-soft">Rules change often — check each store&apos;s current policy before uploading.</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <b>Audible / ACX:</b> ACX has required human narration for author uploads. For Kindle books, Amazon offers its own AI narration
            (&quot;Virtual Voice&quot;) inside KDP for some authors — look for it on your KDP Bookshelf.
          </li>
          <li><b>Google Play Books:</b> accepts audiobooks, including auto-narrated ones, through the Partner Center.</li>
          <li><b>Your own website, Gumroad, Payhip, Patreon:</b> sell or give away the MP3s directly — great as a bonus for newsletter readers.</li>
          <li><b>YouTube / podcast:</b> publish chapter by chapter to find new readers.</li>
        </ul>
        <p className="text-ink-soft">Always tell listeners the narration is AI-generated.</p>
      </section>
    </div>
  );
}
