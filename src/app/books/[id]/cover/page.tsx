import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { readSettings } from "@/lib/book-settings";
import { COVER_STYLES, CREDIT_COSTS, estimatePages, TRIM_SIZES } from "@/lib/config";
import { fileUrl } from "@/lib/book-files";
import { countWords } from "@/lib/services/editing";
import { MIN_PAGES_FOR_SPINE_TEXT } from "@/lib/publishing/cover-pdf";
import { FileCard } from "@/components/FileCard";
import { CoverStudio } from "./CoverStudio";
import { OwnCover } from "./OwnCover";
import { BookCopy, ImageIcon } from "lucide-react";

type CoverMeta = { source?: string; mode?: string; role?: string };
type PrintMeta = { pageCount?: number; trimLabel?: string; paper?: string; coverWidthIn?: number; coverHeightIn?: number; spineIn?: number; ingramWidthIn?: number; ingramSpineIn?: number };

export default async function CoverPage({ params, searchParams }: PageProps<"/books/[id]/cover">) {
  const user = await pageUser();
  const { id } = await params;
  const { mode } = await searchParams;
  const own = mode === "own";
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: {
      files: { where: { kind: { in: ["cover_art", "print_cover_pdf", "ingram_cover_pdf", "interior_pdf"] } }, orderBy: { createdAt: "desc" }, take: 40 },
      chapters: { select: { content: true } },
      marketingKits: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!book) notFound();
  const settings = readSettings(book.settings);
  const blurb = (book.marketingKits[0]?.data as { blurb?: string } | undefined)?.blurb ?? "";
  // Finished front / back covers uploaded under "I already have a cover" are not artwork for the editor
  const art = book.files.filter((f) => f.kind === "cover_art" && !["front", "back"].includes(((f.meta ?? {}) as CoverMeta).role ?? "")).slice(0, 12);
  const find = (kind: string) => book.files.find((f) => f.kind === kind);
  const kdp = find("print_cover_pdf");
  const ingram = find("ingram_cover_pdf");
  const interior = find("interior_pdf");
  const pm = (kdp?.meta ?? {}) as PrintMeta;
  const interiorPages = ((interior?.meta ?? {}) as PrintMeta).pageCount;
  const words = book.chapters.reduce((n, c) => n + countWords(c.content), 0);
  const ownPic = (fileId: string) => (fileId && book.files.some((f) => f.id === fileId) ? { id: fileId, url: fileUrl(fileId) } : null);
  const base = `/books/${book.id}`;
  const tab = (active: boolean) =>
    `inline-flex min-h-10 items-center rounded-lg px-4 text-[14px] font-semibold transition-colors ${active ? "bg-surface text-ink shadow-card" : "text-text-muted hover:text-ink"}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Cover studio</h1>
        <p className="muted">
          {own
            ? "Already have a cover? Upload it and get every file the stores ask for: the Kindle ebook cover and print-ready full-wrap covers for Amazon KDP and IngramSpark."
            : "Pick artwork (AI or your own picture), add your title and name, then save. Used for the ebook, the paperback and the audiobook."}
        </p>
      </div>

      <div role="tablist" aria-label="Cover options" className="inline-flex gap-1 rounded-xl bg-surface-active p-1">
        <Link role="tab" aria-selected={!own} href={`${base}/cover`} className={tab(!own)}>Design a cover</Link>
        <Link role="tab" aria-selected={own} href={`${base}/cover?mode=own`} className={tab(own)}>I already have a cover</Link>
      </div>

      {own ? (
        <OwnCover
          bookId={book.id}
          trimSizes={Object.entries(TRIM_SIZES).map(([id, t]) => ({ id, label: t.label }))}
          minSpinePages={MIN_PAGES_FOR_SPINE_TEXT}
          initial={{
            front: ownPic(settings.ownFrontId),
            back: ownPic(settings.ownBackId),
            trimSize: settings.trimSize,
            paper: settings.paper,
            pageCount: interiorPages ?? pm.pageCount ?? Math.max(24, estimatePages(words) + 6),
            pageCountFromFiles: Boolean(interiorPages),
            backCoverText: settings.backCoverText,
            coverColor: settings.coverColor,
            coverTextColor: settings.coverTextColor,
          }}
        />
      ) : (
        <CoverStudio
          bookId={book.id}
          book={{ title: book.title, subtitle: book.subtitle, author: book.authorName || user.name || "" }}
          art={art.map((f) => {
            const meta = (f.meta ?? {}) as CoverMeta;
            return { id: f.id, url: fileUrl(f.id), source: meta.source ?? "ai", mode: meta.mode ?? (meta.source === "upload" ? "upload" : "art") };
          })}
          currentCoverUrl={book.coverFileId ? fileUrl(book.coverFileId) : null}
          styles={COVER_STYLES.map((s) => ({ id: s.id, label: s.label }))}
          aiCost={CREDIT_COSTS["design.cover"]}
          back={{ coverColor: settings.coverColor, coverTextColor: settings.coverTextColor, backCoverText: settings.backCoverText, blurb }}
        />
      )}

      {(book.coverFileId || kdp || ingram) && (
        <section className="card space-y-4" id="cover-files">
          <div>
            <h2 className="h2">Your cover files</h2>
            <p className="muted">
              {pm.pageCount ? `Paperback covers made for ${pm.pageCount} pages · ${pm.trimLabel ?? TRIM_SIZES[settings.trimSize].label} · ${pm.paper ?? settings.paper} paper. ` : ""}
              If your page count changes, make the paperback covers again.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {book.coverFileId && <FileCard icon={ImageIcon} title="Ebook cover (JPG)" note="1600 × 2560 px — Kindle, Apple Books, Kobo, Google Play." preview={fileUrl(book.coverFileId)} download={fileUrl(book.coverFileId, true)} />}
            {kdp && (
              <FileCard
                icon={BookCopy}
                title="Amazon KDP paperback cover"
                note={`Full wrap PDF, ${pm.coverWidthIn?.toFixed(3)}" × ${pm.coverHeightIn?.toFixed(3)}" incl. bleed, spine ${pm.spineIn?.toFixed(3)}".`}
                preview={fileUrl(kdp.id)}
                download={fileUrl(kdp.id, true)}
              />
            )}
            {ingram && (
              <FileCard
                icon={BookCopy}
                title="IngramSpark paperback cover"
                note={`Full wrap PDF, ${pm.ingramWidthIn?.toFixed(3) ?? "—"}" × ${pm.coverHeightIn?.toFixed(3)}" incl. bleed, spine ${pm.ingramSpineIn?.toFixed(3) ?? "—"}".`}
                preview={fileUrl(ingram.id)}
                download={fileUrl(ingram.id, true)}
              />
            )}
          </div>
          {!kdp && (
            <p className="meta">
              Paperback covers (KDP / IngramSpark) are made with your book files on the <Link href={`${base}/publish`} className="link">Publish</Link> page, or right away
              under <Link href={`${base}/cover?mode=own`} className="link">I already have a cover</Link>.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
