import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { AUDIENCES, audienceLabel, CREDIT_COSTS, DEFAULT_CHAPTER_COUNT, isPictureBook, lengthOptions, PICTURE_BOOK, unitWords } from "@/lib/config";
import { readSettings } from "@/lib/book-settings";
import { titleCase } from "@/lib/marketing-text";
import { isCompleteChapter } from "@/lib/chapter-check";
import { countWords } from "@/lib/services/editing";
import { fmtNum } from "@/lib/format";
import { BookJourney, type JourneyStep } from "@/components/BookJourney";
import { OutlineButton, ExportButtons, DeleteBookButton, BookBasicsForm, TitleCaseHint } from "./BookActions";
import { ContinuityPanel, StoryBibleEditor } from "./StoryTools";
import { WriteAllChapters } from "./WriteAllChapters";
import { isEmptyBible, readStoryBible } from "@/lib/story-bible";
import type { ContinuityReport } from "@/lib/services/continuity";

export default async function BookPage({ params }: PageProps<"/books/[id]">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      chapters: { orderBy: { number: "asc" } },
      files: { where: { kind: { in: ["epub", "audio_chapter"] } }, select: { kind: true } },
      _count: { select: { marketingKits: true, illustrations: true } },
    },
  });
  if (!book) notFound();

  const written = book.chapters.filter((c) => c.content.trim());
  const totalWords = written.reduce((n, c) => n + countWords(c.content), 0);
  const narrated = book.files.filter((f) => f.kind === "audio_chapter").length;
  const hasFiles = book.files.some((f) => f.kind === "epub");
  const base = `/books/${book.id}`;
  const settings = readSettings(book.settings);
  const u = unitWords(book); // "pages" for picture books
  const picture = isPictureBook(book);
  const suggestedTitle = titleCase(book.title);

  const steps: JourneyStep[] = [
    {
      title: "Outline",
      hint: book.chapters.length ? `${book.chapters.length} ${u.many} planned` : `Plan your ${u.many} with AI`,
      href: `${base}#chapters`,
      done: book.chapters.length > 0,
    },
    {
      title: `Write ${u.many}`,
      hint: book.chapters.length ? `${written.length} of ${book.chapters.length} written` : "After the outline",
      href: `${base}#chapters`,
      done: book.chapters.length > 0 && written.length === book.chapters.length,
    },
    {
      title: "Edit & polish",
      hint: `Proofread / line edit ${u.many}`,
      href: written[0] ? `/editing?chapter=${written[0].id}` : "/editing",
      done: false,
      optional: true,
    },
    {
      title: "Manuscript & format",
      hint: book.authorName ? `By ${book.authorName} · front & back pages` : "Author name, dedication, book size",
      href: `${base}/manuscript`,
      done: Boolean(book.authorName),
    },
    { title: "Cover", hint: book.coverFileId ? "Cover ready" : "AI artwork or your own image", href: `${base}/cover`, done: Boolean(book.coverFileId) },
    { title: "Publishing files", hint: hasFiles ? "EPUB + print PDFs ready" : "EPUB, print PDF, KDP guide", href: `${base}/publish`, done: hasFiles },
    {
      title: "Marketing kit",
      hint: book._count.marketingKits ? "Kit ready" : "Blurb, keywords, posts, emails",
      href: `${base}/marketing`,
      done: book._count.marketingKits > 0,
    },
    {
      title: "Illustrations",
      hint: book._count.illustrations ? `${book._count.illustrations} pictures` : "Pictures with characters that stay the same",
      href: `${base}/illustrations`,
      done: book._count.illustrations > 0,
      optional: true,
    },
    {
      title: "Audiobook",
      hint: written.length ? `${narrated} of ${written.length} ${u.many} narrated` : "AI narrator, MP3 per chapter",
      href: `${base}/audiobook`,
      done: written.length > 0 && narrated >= written.length,
      optional: true,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/books" className="text-sm text-ink-soft hover:underline">← My books</Link>
        <h1 className="h1 mt-2">{book.title}</h1>
        <p className="muted">
          {book.genre} · for {audienceLabel(book.audience)}
          {book.authorName && ` · by ${book.authorName}`}
        </p>
        {suggestedTitle !== book.title && !settings.titleCaseDismissed && (
          <div className="mt-3">
            <TitleCaseHint bookId={book.id} suggestion={suggestedTitle} />
          </div>
        )}
      </div>

      <BookJourney steps={steps} />

      <div className="grid gap-6 lg:grid-cols-3" id="chapters">
        <div className="space-y-6 lg:col-span-2">
          <section className="card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-xl font-bold">{u.Many}</h2>
                <p className="muted">
                  {book.chapters.length
                    ? `${written.length} of ${book.chapters.length} written · ${fmtNum(totalWords)} words`
                    : "Step 1: generate an outline."}
                </p>
              </div>
              <OutlineButton
                bookId={book.id}
                hasChapters={book.chapters.length > 0}
                cost={CREDIT_COSTS["ghostwriting.outline"]}
                defaultCount={picture ? Math.min(Math.max(book.chapters.length || PICTURE_BOOK.defaultPages, PICTURE_BOOK.minPages), PICTURE_BOOK.maxPages) : book.chapters.length || DEFAULT_CHAPTER_COUNT}
                unit={u}
                {...(picture ? { min: PICTURE_BOOK.minPages, max: PICTURE_BOOK.maxPages } : {})}
              />
            </div>

            <WriteAllChapters
              chapters={book.chapters.filter((c) => !c.content.trim()).map((c) => ({ id: c.id, number: c.number, title: c.title }))}
              costPerChapter={CREDIT_COSTS["ghostwriting.chapter"]}
              unit={u}
            />

            {book.chapters.length > 0 && (
              <ol className="mt-4 divide-y divide-line">
                {book.chapters.map((c) => (
                  <li key={c.id}>
                    <Link href={`/books/${book.id}/chapters/${c.id}`} className="flex items-start gap-3 py-3 hover:bg-paper sm:px-2">
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-paper text-xs font-bold">{c.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{c.title}</span>
                        <span className="line-clamp-2 block text-sm text-ink-soft">{c.summary}</span>
                      </span>
                      {c.content.trim() && !isCompleteChapter(c.content) && (
                        <span className="badge shrink-0 bg-danger-bg text-danger" title="The last sentence is not finished — regenerate or fix it">
                          ⚠ ends mid-sentence
                        </span>
                      )}
                      <span className={`badge shrink-0 ${c.content.trim() ? "bg-success-bg text-success" : "bg-paper text-ink-soft"}`}>
                        {c.content.trim() ? `${fmtNum(countWords(c.content))} w` : "Not written"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <StoryBibleEditor
            bookId={book.id}
            bible={readStoryBible(book.storyBible)}
            writtenChapters={written.length}
            buildCost={CREDIT_COSTS["ghostwriting.storyBible"]}
          />
          <ContinuityPanel
            bookId={book.id}
            report={(book.continuityReport as ContinuityReport | null) ?? null}
            cost={CREDIT_COSTS["ghostwriting.continuity"]}
            writtenChapters={written.length}
            hasBible={!isEmptyBible(readStoryBible(book.storyBible))}
          />
        </div>

        <aside className="space-y-4">
          <section className="card">
            <h3 className="font-semibold">Your idea</h3>
            <p className="mt-2 text-sm whitespace-pre-wrap text-ink-soft">{book.idea}</p>
          </section>
          <section className="card">
            <h3 className="font-semibold">🎯 Readers & length</h3>
            <p className="mt-1 muted">Used by the AI for the outline, every chapter, the cover and the marketing kit.</p>
            <BookBasicsForm
              bookId={book.id}
              audience={book.audience}
              audienceNote={book.audienceNote}
              chapterLength={book.chapterLength}
              audiences={AUDIENCES.map((a) => ({ id: a.id, label: a.label }))}
              lengths={lengthOptions()}
            />
          </section>
          <section className="card">
            <h3 className="font-semibold">📄 Quick export</h3>
            <p className="mt-1 muted">Plain Word / Markdown copy of the written chapters. {CREDIT_COSTS["publishing.export"]} credits.</p>
            <ExportButtons bookId={book.id} disabled={written.length === 0} />
          </section>
          <DeleteBookButton bookId={book.id} />
        </aside>
      </div>
    </div>
  );
}
