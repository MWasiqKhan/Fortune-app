import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { CREDIT_COSTS, TRIM_SIZES } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { fmtDate } from "@/lib/format";
import type { MarketingKitData } from "@/lib/services/prompts";
import { blocksBuild, incompleteChapters, KDP_MIN_PAGES } from "@/lib/services/publishing";
import { publishingFingerprint } from "@/lib/publishing/content";
import { quickContinuityCheck } from "@/lib/services/continuity";
import { personalize, withLink } from "@/lib/marketing-text";
import { CopyButton } from "../marketing/MarketingClient";
import { BuildFilesButton } from "./BuildFilesButton";
import { FileCard } from "@/components/FileCard";
import { AlertTriangle, BookCopy, BookOpen, CheckCircle2, FileText, ImageIcon, Smartphone, XCircle } from "lucide-react";

type FileMeta = { pageCount?: number; trimLabel?: string; coverWidthIn?: number; coverHeightIn?: number; spineIn?: number; ingramWidthIn?: number; ingramSpineIn?: number; paper?: string; fingerprint?: string };

function Row({ label, value, copy = true }: { label: string; value: string; copy?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border py-3 last:border-0">
      <div className="min-w-0">
        <p className="text-[12px] font-semibold tracking-[0.06em] text-text-muted uppercase">{label}</p>
        <p className="mt-0.5 text-[14px] break-words whitespace-pre-wrap text-text">{value || <span className="text-text-muted">—</span>}</p>
      </div>
      {copy && value && <CopyButton text={value} small />}
    </div>
  );
}

export default async function PublishPage({ params }: PageProps<"/books/[id]/publish">) {
  const user = await pageUser();
  const { id } = await params;
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      chapters: { select: { content: true } },
      files: { where: { kind: { in: ["epub", "interior_pdf", "print_cover_pdf", "ingram_cover_pdf", "interior_docx"] } } },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!book) notFound();

  const settings = readSettings(book.settings);
  const kit = book.marketingKits[0]?.data as MarketingKitData | undefined;
  const written = book.chapters.filter((c) => c.content.trim()).length;
  const file = (kind: string) => book.files.find((f) => f.kind === kind);
  const epub = file("epub");
  const interior = file("interior_pdf");
  const coverPdf = file("print_cover_pdf");
  const ingramPdf = file("ingram_cover_pdf");
  const docx = file("interior_docx");
  const meta = (interior?.meta ?? {}) as FileMeta;
  const base = `/books/${book.id}`;
  const [bad, current, continuity] = await Promise.all([incompleteChapters(book.id), publishingFingerprint(book.id), quickContinuityCheck(book.id)]);
  // Built from different content than what the book has now → the files are stale
  const blocked = blocksBuild(book, bad);
  const outOfDate = Boolean(interior && meta.fingerprint && meta.fingerprint !== current);
  const description = kit ? withLink(personalize(kit.amazonDescription, book), book.bookLink) : "";

  const checks: { ok: boolean; text: string; fix: string; warn?: boolean; soft?: boolean }[] = [
    { ok: written > 0, text: `${written} of ${book.chapters.length} chapters written`, fix: base, warn: written < book.chapters.length },
    ...bad.map((c) => ({
      ok: false,
      soft: !blocked, // the author's own uploaded text: a warning, not a blocker
      text: `Chapter ${c.number} ("${c.title}") is not finished — it ends with "${c.ending}"`,
      fix: `${base}/chapters/${c.id}`,
    })),
    { ok: Boolean(book.authorName), text: book.authorName ? `Author: ${book.authorName}` : "Author name missing", fix: `${base}/manuscript` },
    { ok: Boolean(book.coverFileId), text: book.coverFileId ? "Cover ready" : "No cover yet (files still work, but you need one to publish)", fix: `${base}/cover`, soft: true },
    { ok: Boolean(kit), text: kit ? "Marketing kit ready (description & keywords)" : "No marketing kit yet — needed for the Amazon description", fix: `${base}/marketing`, soft: true },
  ];
  const canBuild = written > 0 && Boolean(book.authorName) && !blocked;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="h1">Publish your book</h1>
        <p className="muted">We build the exact files Amazon KDP (and other stores) ask for. Then you upload them yourself — it takes about 20 minutes.</p>
      </div>

      <section className="card">
        <h2 className="h2">1. Check</h2>
        <ul className="mt-3 divide-y divide-border">
          {checks.map((c) => {
            const state = c.ok && !c.warn ? "ok" : c.ok || c.soft ? "warn" : "bad";
            const Icon = state === "ok" ? CheckCircle2 : state === "warn" ? AlertTriangle : XCircle;
            return (
              <li key={c.text} className="flex items-center justify-between gap-3 py-2.5">
                <span className="flex items-start gap-2.5 text-[14px] text-text">
                  <Icon
                    size={18}
                    strokeWidth={1.8}
                    className={`mt-0.5 shrink-0 ${state === "ok" ? "text-success" : state === "warn" ? "text-warning" : "text-danger"}`}
                    aria-label={state === "ok" ? "Done" : state === "warn" ? "Check" : "Needs fixing"}
                  />
                  {c.text}
                </span>
                {(!c.ok || c.warn) && (
                  <Link href={c.fix} className="btn-secondary btn-sm">
                    Fix
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="h2">2. Build the files</h2>
            <p className="muted">
              Ebook (EPUB) + paperback interior PDF + Word (.docx) + paperback cover PDFs for Amazon KDP and IngramSpark · {CREDIT_COSTS["publishing.epubPdf"]} credits. Build again after any change.
            </p>
          </div>
          <BuildFilesButton bookId={book.id} cost={CREDIT_COSTS["publishing.epubPdf"]} disabled={!canBuild} again={Boolean(epub)} />
        </div>

        {blocked && (
          <p className="rounded-[10px] bg-danger-bg p-3 text-[14px] text-danger">
            Finish {bad.length === 1 ? "the chapter" : `the ${bad.length} chapters`} marked in red above before building — a chapter that stops mid-sentence would go into
            your ebook and paperback.
          </p>
        )}
        {continuity.length > 0 && (
          <div className="rounded-[12px] border border-gold-soft-border bg-warning-bg p-4 text-[14px] text-warning">
            <p className="font-semibold">Possible continuity problems ({continuity.length}) — please check before you publish:</p>
            <ul className="mt-2 space-y-1">
              {continuity.slice(0, 12).map((it, i) => (
                <li key={i}>
                  <Link href={`${base}/chapters/${it.chapterId}`} className="font-semibold underline">Chapter {it.chapterNumber}</Link>: {it.problem}
                </li>
              ))}
            </ul>
            <p className="meta mt-2">
              This quick check only compares names and places with your Story Bible. For a full check use{" "}
              <Link href={base} className="underline">Check continuity</Link> on the book page.
            </p>
          </div>
        )}
        {outOfDate && (
          <p className="rounded-[10px] border border-danger/30 bg-danger-bg p-3 text-[14px] font-semibold text-danger">
            Your files are out of date — a chapter, the cover or the book details changed after they were built. Rebuild before uploading to KDP.
          </p>
        )}
        {epub && interior && coverPdf && (
          <>
            <p className="meta">
              Built {fmtDate(epub.createdAt)} · {meta.pageCount} pages · {meta.trimLabel ?? TRIM_SIZES[settings.trimSize].label}
            </p>
            {meta.pageCount !== undefined && meta.pageCount < KDP_MIN_PAGES && (
              <p className="rounded-[10px] bg-danger-bg p-3 text-[14px] text-danger">
                Your paperback has only {meta.pageCount} pages — Amazon needs at least {KDP_MIN_PAGES}. The ebook is fine.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col rounded-[14px] border border-border p-4">
                <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-active text-ink">
                  <Smartphone size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <p className="mt-3 text-[15px] font-semibold text-ink">Ebook (Kindle, Apple, Kobo, Google)</p>
                <p className="meta">EPUB file — upload as the &quot;manuscript&quot; for a Kindle eBook.</p>
                <a href={fileUrl(epub.id, true)} className="btn-primary mt-3 w-full">Download EPUB</a>
              </div>
              <div className="flex flex-col rounded-[14px] border border-border p-4">
                <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-active text-ink">
                  <BookOpen size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <p className="mt-3 text-[15px] font-semibold text-ink">Paperback interior</p>
                <p className="meta">Print-ready PDF, fonts embedded, no bleed.</p>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                  <a href={fileUrl(interior.id)} target="_blank" rel="noreferrer" className="btn-secondary">Preview</a>
                  <a href={fileUrl(interior.id, true)} className="btn-primary">Download</a>
                </div>
              </div>
              <div className="flex flex-col rounded-[14px] border border-border p-4">
                <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-active text-ink">
                  <BookCopy size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <p className="mt-3 text-[15px] font-semibold text-ink">Amazon KDP cover (full wrap)</p>
                <p className="meta">
                  Back + spine + front, {meta.coverWidthIn?.toFixed(3)}&quot; × {meta.coverHeightIn?.toFixed(3)}&quot; incl. bleed, spine {meta.spineIn?.toFixed(3)}&quot;.
                </p>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-3">
                  <a href={fileUrl(coverPdf.id)} target="_blank" rel="noreferrer" className="btn-secondary">Preview</a>
                  <a href={fileUrl(coverPdf.id, true)} className="btn-primary">Download</a>
                </div>
              </div>
              <div className="flex flex-col rounded-[14px] border border-border p-4">
                <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-surface-active text-ink">
                  <ImageIcon size={20} strokeWidth={1.8} aria-hidden />
                </span>
                <p className="mt-3 text-[15px] font-semibold text-ink">Ebook cover (JPG)</p>
                <p className="meta">1600 × 2560 px — upload as the Kindle eBook cover.</p>
                {book.coverFileId ? (
                  <a href={fileUrl(book.coverFileId, true)} className="btn-primary mt-3 w-full">Download cover</a>
                ) : (
                  <Link href={`${base}/cover`} className="btn-secondary mt-3 w-full">Make a cover first</Link>
                )}
              </div>
              {ingramPdf && (
                <FileCard
                  icon={BookCopy}
                  title="IngramSpark cover (full wrap)"
                  note={`For IngramSpark (bookstores, libraries) · ${meta.ingramWidthIn?.toFixed(3)}" × ${meta.coverHeightIn?.toFixed(3)}" incl. bleed, spine ${meta.ingramSpineIn?.toFixed(3)}" (${meta.paper ?? "white"} paper).`}
                  preview={fileUrl(ingramPdf.id)}
                  download={fileUrl(ingramPdf.id, true)}
                />
              )}
              {docx && <FileCard icon={FileText} title="Word document (.docx)" note="Formatted manuscript — same layout as the PDF, editable in Word." download={fileUrl(docx.id, true)} cta="Download .docx" />}
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h2 className="h2">3. Book details for Amazon</h2>
        <p className="muted">Copy each field into KDP.</p>
        <div className="mt-2">
          <Row label="Title" value={book.title} />
          <Row label="Subtitle" value={book.subtitle} />
          <Row label="Author" value={book.authorName} />
          <Row label="Description (paste into KDP's description box)" value={description} />
          <Row label="7 keywords (one per box)" value={kit?.keywords.join("\n") ?? ""} />
          <Row label="Categories (suggested)" value={kit?.categories?.join("\n") ?? ""} />
          <Row label="Language" value="English" copy={false} />
          <Row label="Paperback trim size" value={`${TRIM_SIZES[settings.trimSize].label} · white paper · no bleed · matte or glossy cover`} copy={false} />
          <Row label="Suggested ebook price" value="$2.99 – $9.99 (Amazon pays 70% royalty in this range)" copy={false} />
        </div>
        {!kit && (
          <Link href={`${base}/marketing`} className="btn-secondary mt-3">Generate the marketing kit for description & keywords</Link>
        )}
      </section>

      <section className="card kdp-guide space-y-5 text-[14px]">
        <h2 className="h2">4. Upload to Amazon KDP — step by step</h2>
        <div>
          <h3 className="font-serif text-[18px] font-semibold">Kindle eBook</h3>
          <ol className="mt-2 space-y-2 [counter-reset:step] [&>li]:relative [&>li]:pl-9 [&>li]:[counter-increment:step] [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:left-0 [&>li]:before:grid [&>li]:before:h-6 [&>li]:before:w-6 [&>li]:before:place-items-center [&>li]:before:rounded-full [&>li]:before:bg-ink [&>li]:before:text-[12px] [&>li]:before:font-semibold [&>li]:before:text-white [&>li]:before:content-[counter(step)]">
            <li>Go to <a href="https://kdp.amazon.com" target="_blank" rel="noreferrer" className="link">kdp.amazon.com</a> and sign in (or create a free account; add your tax and bank details once).</li>
            <li>Click <b>+ Create</b> → <b>Kindle eBook</b>.</li>
            <li><b>Details:</b> paste the title, subtitle, author, description, 7 keywords and pick categories from section 3.</li>
            <li><b>Content:</b> upload the <b>EPUB</b> as the manuscript and the <b>cover JPG</b> as the cover. Use the Kindle previewer to check it.</li>
            <li>
              <b>AI disclosure:</b> KDP asks whether AI was used. Answer honestly — say <b>yes</b> for AI-generated text, images or translations.
            </li>
            <li><b>Pricing:</b> choose 70% royalty and a price between $2.99 and $9.99. Click <b>Publish</b>. It usually goes live within 72 hours.</li>
          </ol>
        </div>
        <div>
          <h3 className="font-serif text-[18px] font-semibold">Paperback</h3>
          <ol className="mt-2 space-y-2 [counter-reset:step] [&>li]:relative [&>li]:pl-9 [&>li]:[counter-increment:step] [&>li]:before:absolute [&>li]:before:top-0 [&>li]:before:left-0 [&>li]:before:grid [&>li]:before:h-6 [&>li]:before:w-6 [&>li]:before:place-items-center [&>li]:before:rounded-full [&>li]:before:bg-ink [&>li]:before:text-[12px] [&>li]:before:font-semibold [&>li]:before:text-white [&>li]:before:content-[counter(step)]">
            <li>On your KDP Bookshelf, next to the ebook click <b>+ Create paperback</b> (details are copied over).</li>
            <li>ISBN: choose <b>Get a free KDP ISBN</b> (or enter your own).</li>
            <li>Print options: <b>{TRIM_SIZES[settings.trimSize].label}</b>, <b>white paper</b>, <b>no bleed</b>, cover finish of your choice.</li>
            <li>Upload the <b>interior PDF</b> as the manuscript and choose <b>&quot;Upload a cover you already have&quot;</b> → the <b>cover PDF</b>.</li>
            <li>Open the <b>print previewer</b> and fix anything it flags. Consider ordering a proof copy first.</li>
            <li>Set the price (KDP shows the minimum from printing costs) and publish.</li>
          </ol>
        </div>
        <div>
          <h3 className="font-serif text-[18px] font-semibold">Other stores (optional, more readers)</h3>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 marker:text-gold-strong">
            <li><b>IngramSpark</b> — paperback in bookstores and libraries worldwide: upload the <b>interior PDF</b> and the <b>IngramSpark cover PDF</b> (same trim size and paper as above). IngramSpark needs your own ISBN.</li>
            <li><b>Draft2Digital</b> — one upload of the EPUB reaches Apple Books, Kobo, Barnes & Noble and libraries.</li>
            <li><b>Google Play Books Partner Center</b> — upload the EPUB directly.</li>
            <li>If you join <b>KDP Select</b> (Kindle Unlimited), the ebook must be exclusive to Amazon for 90 days, so skip the other stores during that time.</li>
          </ul>
        </div>
      </section>
    </div>
  );
}
