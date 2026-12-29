import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { BOOK_FONTS, CREDIT_COSTS, TRIM_SIZES } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { countWords } from "@/lib/services/editing";
import { blocksBuild, incompleteChapters, KDP_MIN_PAGES } from "@/lib/services/publishing";
import { publishingFingerprint } from "@/lib/publishing/content";
import { fmtDate, fmtNum } from "@/lib/format";
import { FileCard } from "@/components/FileCard";
import { BuildFilesButton } from "../publish/BuildFilesButton";
import { ManuscriptForm } from "./ManuscriptForm";
import { BookOpen, FileText, Smartphone } from "lucide-react";

type FileMeta = { pageCount?: number; trimLabel?: string; fingerprint?: string };

export default async function ManuscriptPage({ params }: PageProps<"/books/[id]/manuscript">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: { chapters: { orderBy: { number: "asc" } }, files: { where: { kind: { in: ["epub", "interior_pdf", "interior_docx"] } } } },
  });
  if (!book) notFound();
  const words = book.chapters.reduce((n, c) => n + countWords(c.content), 0);
  const written = book.chapters.filter((c) => c.content.trim()).length;
  const file = (kind: string) => book.files.find((f) => f.kind === kind);
  const pdf = file("interior_pdf");
  const docx = file("interior_docx");
  const epub = file("epub");
  const meta = (pdf?.meta ?? {}) as FileMeta;
  const [bad, current] = await Promise.all([incompleteChapters(book.id), publishingFingerprint(book.id)]);
  const blocked = blocksBuild(book, bad);
  const canBuild = written > 0 && Boolean(book.authorName) && !blocked;
  const outOfDate = Boolean(pdf && meta.fingerprint && meta.fingerprint !== current);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="h1">Manuscript & format</h1>
        <p className="muted">
          A manuscript is your chapters plus the pages around them (title page, copyright, dedication, about the author) in the size and font of a real
          book. Fill this in, save, then download your formatted book at the bottom of this page.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card py-5">
          <p className="eyebrow">Chapters written</p>
          <p className="mt-1 font-serif text-[28px] leading-none font-semibold text-ink">
            {written} / {book.chapters.length}
          </p>
        </div>
        <div className="card py-5">
          <p className="eyebrow">Total words</p>
          <p className="mt-1 font-serif text-[28px] leading-none font-semibold text-ink">{fmtNum(words)}</p>
        </div>
        <div className="card py-5">
          <p className="eyebrow">Reading time</p>
          <p className="mt-1 font-serif text-[28px] leading-none font-semibold text-ink">≈ {Math.max(1, Math.round(words / 250))} min</p>
        </div>
      </div>

      <ManuscriptForm
        bookId={book.id}
        words={words}
        hasFiles={Boolean(pdf)}
        initial={{ title: book.title, subtitle: book.subtitle, authorName: book.authorName || user.name || "", settings: readSettings(book.settings) }}
        trimSizes={Object.entries(TRIM_SIZES).map(([id, t]) => ({ id, label: t.label }))}
        fonts={Object.entries(BOOK_FONTS).map(([id, f]) => ({ id, label: f.label }))}
      />

      <section id="downloads" className="card scroll-mt-24 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-3 font-serif text-[20px] font-semibold">
              <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-[14px] font-semibold text-white">4</span>
              Download your formatted book
            </h2>
            <p className="muted mt-1">
              Print-ready PDF, Word (.docx) and ebook (EPUB), all in the size and font you chose · {CREDIT_COSTS["publishing.epubPdf"]} credits. Save your changes
              above first, and build again after any change.
            </p>
          </div>
          <BuildFilesButton bookId={book.id} cost={CREDIT_COSTS["publishing.epubPdf"]} disabled={!canBuild} again={Boolean(pdf)} label={pdf ? "Rebuild formatted files" : "Format & build files"} />
        </div>

        {!book.authorName && <p className="rounded-[10px] bg-info-bg p-3 text-[14px] text-info">Type the author name in step 1 and click “Save manuscript” — then you can build the files.</p>}
        {written === 0 && <p className="rounded-[10px] bg-danger-bg p-3 text-[14px] text-danger">This book has no text yet.</p>}
        {bad.length > 0 && (
          <p className={`rounded-[10px] p-3 text-[14px] ${blocked ? "bg-danger-bg text-danger" : "bg-warning-bg text-warning"}`}>
            {bad.length === 1 ? "One chapter ends" : `${bad.length} chapters end`} without a full stop ({bad.map((c) => `Chapter ${c.number}: “${c.ending}”`).join("; ")}).{" "}
            {blocked ? (
              <>Finish {bad.length === 1 ? "it" : "them"} before building. <Link href={`/books/${book.id}/chapters/${bad[0].id}`} className="font-semibold underline">Open chapter {bad[0].number}</Link></>
            ) : (
              "If that is how you wrote it, you can still build — your text is printed exactly as uploaded."
            )}
          </p>
        )}
        {outOfDate && (
          <p className="rounded-[10px] border border-danger/30 bg-danger-bg p-3 text-[14px] font-semibold text-danger">
            These files are out of date — the text or the format changed after they were built. Click “Rebuild formatted files”.
          </p>
        )}

        {pdf && (
          <>
            <p className="meta">
              Built {fmtDate(pdf.createdAt)} · {meta.pageCount} pages · {meta.trimLabel}
              {meta.pageCount !== undefined && meta.pageCount < KDP_MIN_PAGES && ` · Paperbacks need at least ${KDP_MIN_PAGES} pages (the ebook and Word file are fine)`}
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              <FileCard icon={BookOpen} title="Print-ready PDF" note="For the paperback (KDP, IngramSpark) — fonts embedded, page numbers, headers." preview={fileUrl(pdf.id)} download={fileUrl(pdf.id, true)} />
              {docx && <FileCard icon={FileText} title="Word document (.docx)" note="Same layout as the PDF — keep editing it in Word if you like." download={fileUrl(docx.id, true)} cta="Download .docx" />}
              {epub && <FileCard icon={Smartphone} title="Ebook (EPUB)" note="For Kindle, Apple Books, Kobo and Google Play." download={fileUrl(epub.id, true)} cta="Download EPUB" />}
            </div>
            <p className="meta">
              Need a cover too? <Link href={`/books/${book.id}/cover`} className="link">Cover studio</Link> · Ready to publish?{" "}
              <Link href={`/books/${book.id}/publish`} className="link">KDP guide & all files</Link>
            </p>
          </>
        )}
      </section>
    </div>
  );
}
