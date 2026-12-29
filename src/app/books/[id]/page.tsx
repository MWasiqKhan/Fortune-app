import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, PenLine } from "lucide-react";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import {
  AUDIENCES,
  audienceLabel,
  CREDIT_COSTS,
  DEFAULT_CHAPTER_COUNT,
  estimatePages,
  isPictureBook,
  lengthOptions,
  PICTURE_BOOK,
  unitWords,
} from "@/lib/config";
import { readSettings } from "@/lib/book-settings";
import { titleCase } from "@/lib/marketing-text";
import { isCompleteChapter } from "@/lib/chapter-check";
import { countWords } from "@/lib/services/editing";
import { narrationCost } from "@/lib/services/audiobook";
import { bookStatuses, STATUS_TONE } from "@/lib/book-status";
import { journeySteps, nextStep, type JourneyStep } from "@/lib/book-journey";
import { fileUrl } from "@/lib/book-files";
import { fmtNum } from "@/lib/format";
import { BookJourney } from "@/components/BookJourney";
import { BookCover } from "@/components/ui/BookCover";
import { Badge, type Tone } from "@/components/ui/Badge";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { OutlineButton, BookBasicsForm, TitleCaseHint, BookMenu, QuickDownload } from "./BookActions";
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
      files: { where: { kind: { in: ["epub", "audio_chapter"] } }, select: { kind: true, chapterId: true } },
      _count: { select: { marketingKits: true, illustrations: true } },
    },
  });
  if (!book) notFound();

  const [statuses, edits] = await Promise.all([
    bookStatuses([book.id]),
    db.chapterVersion.groupBy({ by: ["chapterId"], where: { chapter: { bookId: book.id }, reason: "edit" }, _count: { _all: true } }),
  ]);
  const status = statuses.get(book.id)!;
  const written = book.chapters.filter((c) => c.content.trim());
  const totalWords = written.reduce((n, c) => n + countWords(c.content), 0);
  const hasFiles = book.files.some((f) => f.kind === "epub");
  const narratedIds = new Set(book.files.filter((f) => f.kind === "audio_chapter").map((f) => f.chapterId));
  const editedIds = new Set(edits.map((e) => e.chapterId));
  const report = (book.continuityReport as ContinuityReport | null) ?? null;
  const issuesFor = (chapterId: string) => report?.issues.filter((i) => i.chapterId === chapterId).length ?? 0;
  const settings = readSettings(book.settings);
  const u = unitWords(book); // "pages" for picture books
  const picture = isPictureBook(book);
  const suggestedTitle = titleCase(book.title);
  const base = `/books/${book.id}`;

  const steps = journeySteps(book);
  const next = nextStep(steps);
  const doneSteps = steps.filter((s) => s.done).length;
  const firstUnwritten = book.chapters.find((c) => !c.content.trim());
  const firstUnnarrated = written.find((c) => !narratedIds.has(c.id));

  /** The concrete next action with its price ("Narrate chapter 2 · 30 credits"). */
  function nextAction(step: JourneyStep | null): { label: string; href: string } | null {
    if (!step) return null;
    switch (step.title) {
      case "Outline":
        return { label: `Generate outline · ${CREDIT_COSTS["ghostwriting.outline"]} credits`, href: `${base}#chapters` };
      case `Write ${u.many}`:
        return firstUnwritten
          ? { label: `Write ${u.one} ${firstUnwritten.number} · ${CREDIT_COSTS["ghostwriting.chapter"]} credits`, href: `${base}/chapters/${firstUnwritten.id}` }
          : null;
      case "Manuscript & format":
        return { label: "Set up the manuscript · free", href: step.href };
      case "Cover":
        return { label: `Design the cover · ${CREDIT_COSTS["design.cover"]} credits`, href: step.href };
      case "Publishing files":
        return { label: `Build publishing files · ${CREDIT_COSTS["publishing.epubPdf"]} credits`, href: step.href };
      case "Marketing kit":
        return { label: `Create marketing kit · ${CREDIT_COSTS["marketing.kit"]} credits`, href: step.href };
      case "Illustrations":
        return { label: `Add illustrations · from ${CREDIT_COSTS["illustration.draft"]} credits`, href: step.href };
      case "Audiobook":
        return firstUnnarrated
          ? { label: `Narrate ${u.one} ${firstUnnarrated.number} · ${narrationCost(firstUnnarrated, picture)} credits`, href: step.href }
          : { label: "Open the audiobook", href: step.href };
      default:
        return { label: step.title, href: step.href };
    }
  }
  const action = nextAction(next);

  /** Status badge of one chapter row. */
  function chapterBadge(c: { id: string; content: string }): { tone: Tone; label: string; title?: string } {
    if (!c.content.trim()) return { tone: "warning", label: "Not written" };
    const issues = issuesFor(c.id);
    if (issues) return { tone: "danger", label: `${issues} issue${issues === 1 ? "" : "s"}` };
    if (!isCompleteChapter(c.content)) return { tone: "danger", label: "Ends mid-sentence", title: "The last sentence is not finished — regenerate or fix it" };
    if (narratedIds.has(c.id)) return { tone: "info", label: "Narrated" };
    if (editedIds.has(c.id)) return { tone: "success", label: "Edited" };
    return { tone: "neutral", label: "Written" };
  }

  const menu = <BookMenu bookId={book.id} exportCost={CREDIT_COSTS["publishing.export"]} canExport={written.length > 0} />;

  return (
    <div className="space-y-8">
      {/* Book header */}
      <section className="card flex flex-col gap-6 lg:flex-row lg:items-start">
        <BookCover id={book.id} title={book.title} author={book.authorName} src={book.coverFileId ? fileUrl(book.coverFileId) : null} width={140} className="self-center sm:self-start" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Badge tone={STATUS_TONE[status.tone]}>{hasFiles ? "Files ready for Amazon" : status.label}</Badge>
            <div className="lg:hidden">{menu}</div>
          </div>
          <h1 className="mt-2 font-serif text-[30px] leading-tight font-semibold text-ink sm:text-[40px]">{book.title}</h1>
          <p className="meta mt-1">
            {book.genre} · {audienceLabel(book.audience)}
            {book.authorName && ` · by ${book.authorName}`} · {book.chapters.length} {u.many}
            {totalWords > 0 && ` · ${fmtNum(totalWords)} words · ≈ ${estimatePages(totalWords)} pages`}
          </p>
          <div className="mt-4 flex max-w-md items-center gap-3">
            <ProgressBar value={doneSteps} max={steps.length} label="Book progress" className="flex-1" />
            <span className="meta whitespace-nowrap">
              {doneSteps} of {steps.length} steps done
            </span>
          </div>
          {suggestedTitle !== book.title && !settings.titleCaseDismissed && (
            <div className="mt-4">
              <TitleCaseHint bookId={book.id} suggestion={suggestedTitle} />
            </div>
          )}
        </div>
        <div className="w-full shrink-0 lg:w-72">
          <div className="hidden justify-end lg:flex">{menu}</div>
          <div className="mt-2 rounded-[14px] border border-gold-soft-border bg-gold-soft p-4">
            <p className="text-[12px] font-semibold tracking-[0.06em] text-gold-soft-text uppercase">{action ? "Next step" : "All steps done"}</p>
            {next && <p className="mt-1 text-[14px] text-text">{next.hint}</p>}
            <div className="mt-3 flex flex-col gap-2">
              {action && (
                <Link href={action.href} className="btn-primary w-full text-center whitespace-normal">
                  {action.label}
                </Link>
              )}
              {hasFiles && (
                <Link href={`${base}/publish`} className="btn-secondary w-full">
                  <Download size={17} strokeWidth={1.8} aria-hidden /> Download publishing files
                </Link>
              )}
              {written.length > 0 && <QuickDownload bookId={book.id} cost={CREDIT_COSTS["publishing.export"]} />}
              {written.length > 0 && (
                <Link href={`${base}/manuscript#downloads`} className="btn-ghost w-full">
                  Formatted PDF / Word / EPUB →
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      <BookJourney steps={steps} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" id="chapters">
        {/* Chapters */}
        <section className="card min-w-0 scroll-mt-24 self-start">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="h2">{u.Many}</h2>
              <p className="muted">
                {book.chapters.length ? `${written.length} of ${book.chapters.length} written · ${fmtNum(totalWords)} words` : "Step 1: generate an outline."}
              </p>
            </div>
            {written.length > 0 && (
              <Link href="#continuity" className="btn-secondary btn-sm">
                Check continuity · {CREDIT_COSTS["ghostwriting.continuity"]} cr
              </Link>
            )}
          </div>

          <div className="mt-4">
            <OutlineButton
              bookId={book.id}
              hasChapters={book.chapters.length > 0}
              cost={CREDIT_COSTS["ghostwriting.outline"]}
              defaultCount={
                picture
                  ? Math.min(Math.max(book.chapters.length || PICTURE_BOOK.defaultPages, PICTURE_BOOK.minPages), PICTURE_BOOK.maxPages)
                  : book.chapters.length || DEFAULT_CHAPTER_COUNT
              }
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
            <ol className="mt-4 divide-y divide-border">
              {book.chapters.map((c) => {
                const badge = chapterBadge(c);
                return (
                  <li key={c.id}>
                    <Link href={`${base}/chapters/${c.id}`} className="flex items-center gap-4 rounded-[10px] px-2 py-3 hover:bg-surface-soft">
                      <span className="w-7 shrink-0 text-center font-serif text-[20px] font-semibold text-gold-text">{c.number}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">{c.title}</span>
                        {c.summary && <span className="block truncate text-[13px] text-text-muted">{c.summary}</span>}
                      </span>
                      {c.content.trim() && <span className="meta hidden whitespace-nowrap sm:inline">{fmtNum(countWords(c.content))} w</span>}
                      <Badge tone={badge.tone} title={badge.title} className="shrink-0">
                        {badge.label}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        {/* Story Bible, continuity and book settings */}
        <div className="min-w-0 space-y-6">
          <StoryBibleEditor bookId={book.id} bible={readStoryBible(book.storyBible)} writtenChapters={written.length} buildCost={CREDIT_COSTS["ghostwriting.storyBible"]} />
          <ContinuityPanel
            bookId={book.id}
            report={report}
            cost={CREDIT_COSTS["ghostwriting.continuity"]}
            writtenChapters={written.length}
            hasBible={!isEmptyBible(readStoryBible(book.storyBible))}
          />
          <section className="card">
            <h2 className="font-serif text-[20px] font-semibold">Your idea</h2>
            <p className="mt-2 text-[14px] whitespace-pre-wrap text-text-muted">{book.idea}</p>
          </section>
          <section className="card">
            <h2 className="flex items-center gap-2 font-serif text-[20px] font-semibold">
              <PenLine size={18} strokeWidth={1.8} aria-hidden /> Readers & length
            </h2>
            <p className="muted mt-1">Used by the AI for the outline, every chapter, the cover and the marketing kit.</p>
            <BookBasicsForm
              bookId={book.id}
              audience={book.audience}
              audienceNote={book.audienceNote}
              chapterLength={book.chapterLength}
              audiences={AUDIENCES.map((a) => ({ id: a.id, label: a.label }))}
              lengths={lengthOptions()}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
