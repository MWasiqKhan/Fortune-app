import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageUser } from "@/lib/auth";
import { CREDIT_COSTS } from "@/lib/config";
import type { MarketingKitData } from "@/lib/services/prompts";
import { fmtDate } from "@/lib/format";
import { GenerateKitButton, CopyButton } from "./MarketingClient";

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
  const book = await db.book.findFirst({
    where: { id, userId: user.id },
    include: { marketingKits: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!book) notFound();
  const latest = book.marketingKits[0];
  const kit = latest?.data as MarketingKitData | undefined;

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

      {!kit ? (
        <div className="card py-10 text-center muted">
          You&apos;ll get: back-cover blurb · Amazon description · 7 KDP keywords · 5 social posts · ad copy · 3-email launch sequence.
          <br />Tip: generate the outline first for a better kit.
        </div>
      ) : (
        <>
          <Block title="Back-cover blurb" copy={kit.blurb}>
            <p className="prose-book">{kit.blurb}</p>
          </Block>
          <Block title="Amazon description (HTML)" copy={kit.amazonDescription}>
            <pre className="overflow-x-auto rounded-lg bg-paper p-3 text-sm whitespace-pre-wrap">{kit.amazonDescription}</pre>
          </Block>
          <Block title="7 KDP keywords" copy={kit.keywords.join("\n")}>
            <ol className="flex flex-wrap gap-2">
              {kit.keywords.map((k, i) => (
                <li key={i} className="badge bg-gold-soft px-3 py-1 text-sm text-ink">{k}</li>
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
          <Block title="Social posts" copy={kit.socialPosts.map((p) => `[${p.platform}]\n${p.text}`).join("\n\n")}>
            <div className="space-y-3">
              {kit.socialPosts.map((p, i) => (
                <div key={i} className="rounded-lg bg-paper p-3">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-gold uppercase">{p.platform}</span>
                    <CopyButton text={p.text} small />
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{p.text}</p>
                </div>
              ))}
            </div>
          </Block>
          <Block title="Ad copy" copy={`${kit.adCopy.headline}\n\n${kit.adCopy.primaryText}\n\n[${kit.adCopy.callToAction}]`}>
            <p className="font-bold">{kit.adCopy.headline}</p>
            <p className="mt-2 text-sm whitespace-pre-wrap">{kit.adCopy.primaryText}</p>
            <span className="badge mt-3 bg-ink px-3 py-1 text-white">{kit.adCopy.callToAction}</span>
          </Block>
          <Block title="Launch email sequence" copy={kit.emailSequence.map((e, i) => `Email ${i + 1}: ${e.subject}\n\n${e.body}`).join("\n\n---\n\n")}>
            <div className="space-y-3">
              {kit.emailSequence.map((e, i) => (
                <details key={i} className="rounded-lg bg-paper p-3" open={i === 0}>
                  <summary className="cursor-pointer text-sm font-semibold">Email {i + 1}: {e.subject}</summary>
                  <p className="mt-2 text-sm whitespace-pre-wrap">{e.body}</p>
                </details>
              ))}
            </div>
          </Block>
        </>
      )}
    </div>
  );
}
