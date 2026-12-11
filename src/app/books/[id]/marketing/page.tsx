import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS } from "@/lib/config";
import type { MarketingKitData } from "@/lib/services/prompts";
import { fmtDate } from "@/lib/format";
import { LINK_PLACEHOLDER, personalize, stripMarkdown, withLink } from "@/lib/marketing-text";
import { BookLinkForm, CopyButton, GenerateKitButton, UseSubtitleButton } from "./MarketingClient";

function Block({ title, copy, children }: { title: string; copy: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-serif text-lg font-bold">{title}</h2>
        <CopyButton text={copy} />
      </div>
      {children}
    </section>
  );
}

export default async function MarketingPage({ params }: PageProps<"/books/[id]/marketing">) {
  const user = await pageUser();
  const { id } = await params;
  const found = await db.book.findFirst({
    where: { id, userId: user.id },
    include: { marketingKits: { orderBy: { createdAt: "desc" }, take: 1 }, _count: { select: { chapters: true } } },
  });
  if (!found) notFound();
  // Author name from the Manuscript page, else the account name — never "[Author Name]"
  const book = { ...found, authorName: found.authorName || user.name || "" };
  const latest = book.marketingKits[0];
  const kit = latest?.data as MarketingKitData | undefined;

  // Older kits may still contain markdown or "[Author Name]" — clean them on display, then put in the real link.
  const plain = (s: string) => withLink(personalize(stripMarkdown(s), book), book.bookLink);
  const html = (s: string) => withLink(personalize(s, book), book.bookLink);
  const needsLink = Boolean(kit) && !book.bookLink && JSON.stringify(kit).includes(LINK_PLACEHOLDER);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href={`/books/${book.id}`} className="text-sm text-ink-soft hover:underline">← {book.title}</Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Marketing kit</h1>
          <p className="muted">{latest ? `Generated ${fmtDate(latest.createdAt)}` : "Everything you need to launch, in one click."}</p>
        </div>
        <GenerateKitButton bookId={book.id} cost={CREDIT_COSTS["marketing.kit"]} again={Boolean(kit)} />
      </div>

      <section className={`card space-y-2 ${needsLink ? "border-gold bg-gold-soft" : ""}`}>
        <h2 className="font-semibold">🔗 Your book link</h2>
        <p className="text-sm text-ink-soft">
          {needsLink ? (
            <>
              <b>Add your book link to fill this in.</b> Posts, ads and emails show <code>{LINK_PLACEHOLDER}</code> where your link (e.g. your Amazon page) goes.
            </>
          ) : (
            "Set it once — every post and email in the kit uses it."
          )}
        </p>
        <BookLinkForm bookId={book.id} initial={book.bookLink} />
        {!found.authorName && (
          <p className="text-xs text-ink-soft">
            Tip: add the author name on the{" "}
            <Link href={`/books/${book.id}/manuscript`} className="underline">
              Manuscript page
            </Link>{" "}
            before generating, so the emails are signed with it.
          </p>
        )}
      </section>

      {!kit ? (
        <div className="card py-10 text-center muted">
          You&apos;ll get: back-cover blurb · Amazon description · 7 KDP keywords · categories · subtitle ideas · 5 social posts · ad copy · 3-email
          launch sequence.
          {book._count.chapters === 0 && (
            <>
              <br />
              Tip: generate the outline first for a better kit.
            </>
          )}
        </div>
      ) : (
        <>
          <Block title="Back-cover blurb" copy={plain(kit.blurb)}>
            <p className="prose-book">{plain(kit.blurb)}</p>
          </Block>
          <Block title="Amazon description (HTML)" copy={html(kit.amazonDescription)}>
            <pre className="overflow-x-auto rounded-lg bg-paper p-3 text-sm whitespace-pre-wrap">{html(kit.amazonDescription)}</pre>
          </Block>
          <Block title="7 KDP keywords" copy={kit.keywords.map(plain).join("\n")}>
            <ol className="flex flex-wrap gap-2">
              {kit.keywords.map((k, i) => (
                <li key={i} className="badge bg-gold-soft px-3 py-1 text-sm text-ink">{plain(k)}</li>
              ))}
            </ol>
          </Block>
          {kit.categories && kit.categories.length > 0 && (
            <Block title="Amazon categories" copy={kit.categories.join("\n")}>
              <ul className="space-y-1 text-sm">
                {kit.categories.map((c, i) => <li key={i}>📂 {c}</li>)}
              </ul>
            </Block>
          )}
          {kit.subtitles && kit.subtitles.length > 0 && (
            <Block title="Subtitle ideas" copy={kit.subtitles.map(plain).join("\n")}>
              <ul className="space-y-2 text-sm">
                {kit.subtitles.map((s, i) => (
                  <li key={i} className="flex items-center justify-between gap-2">
                    <span>{plain(s)}</span>
                    <UseSubtitleButton bookId={book.id} subtitle={plain(s)} current={book.subtitle === plain(s)} />
                  </li>
                ))}
              </ul>
            </Block>
          )}
          <Block title="Social posts" copy={kit.socialPosts.map((p) => `[${p.platform}]\n${plain(p.text)}`).join("\n\n")}>
            <div className="space-y-3">
              {kit.socialPosts.map((p, i) => (
                <div key={i} className="rounded-lg bg-paper p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-gold-text uppercase">{p.platform}</span>
                    <CopyButton text={plain(p.text)} small />
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{plain(p.text)}</p>
                </div>
              ))}
            </div>
          </Block>
          <Block title="Ad copy" copy={`${plain(kit.adCopy.headline)}\n\n${plain(kit.adCopy.primaryText)}\n\n[${plain(kit.adCopy.callToAction)}]`}>
            <p className="font-bold">{plain(kit.adCopy.headline)}</p>
            <p className="mt-2 text-sm whitespace-pre-wrap">{plain(kit.adCopy.primaryText)}</p>
            <span className="badge mt-3 bg-ink px-3 py-1 text-white">{plain(kit.adCopy.callToAction)}</span>
          </Block>
          <Block
            title="Launch email sequence"
            copy={kit.emailSequence.map((e, i) => `Email ${i + 1}: ${plain(e.subject)}\n\n${plain(e.body)}`).join("\n\n---\n\n")}
          >
            <div className="space-y-3">
              {kit.emailSequence.map((e, i) => (
                <details key={i} className="rounded-lg bg-paper p-3" open={i === 0}>
                  <summary className="cursor-pointer text-sm font-semibold">
                    Email {i + 1}: {plain(e.subject)}
                  </summary>
                  <p className="mt-2 text-sm whitespace-pre-wrap">{plain(e.body)}</p>
                </details>
              ))}
            </div>
          </Block>
        </>
      )}
    </div>
  );
}
