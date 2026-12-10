/**
 * ONE-TIME CLEANUP of saved marketing kits made before the markdown fix:
 *  - removes markdown (*Title*, **bold**, # headings) from all plain-text parts
 *    (blurb, keywords, social posts, ad copy, emails, subtitles)
 *  - fills "[Author Name]" / "[Book Title]" with the book's real author and title, and turns
 *    "[link]"-style placeholders into {{BOOK_LINK}}
 *  - makes the title's capitalization match the saved title
 * The Amazon description stays HTML (only **bold** → <b>, placeholders filled).
 * Nothing else is changed. Kits are only updated if something actually changes.
 *
 *   Preview (changes nothing):   npx tsx scripts/clean-marketing-kits.ts
 *   Apply the changes:           npx tsx scripts/clean-marketing-kits.ts --apply
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import { markdownToKdpHtml, personalize, stripMarkdown } from "../src/lib/marketing-text";

const db = new PrismaClient();
const APPLY = process.argv.includes("--apply");

type Kit = {
  blurb?: string;
  amazonDescription?: string;
  keywords?: string[];
  categories?: string[];
  subtitles?: string[];
  socialPosts?: { platform: string; text: string }[];
  adCopy?: { headline: string; primaryText: string; callToAction: string };
  emailSequence?: { subject: string; body: string }[];
};

async function main() {
  const kits = await db.marketingKit.findMany({ include: { book: { select: { title: true, authorName: true } } }, orderBy: { createdAt: "asc" } });
  let changed = 0;
  for (const k of kits) {
    const book = k.book;
    const plain = (s: unknown) => (typeof s === "string" ? personalize(stripMarkdown(s), book).trim() : s);
    const d = k.data as Kit;
    const clean: Kit = {
      ...d,
      blurb: plain(d.blurb) as string,
      amazonDescription: typeof d.amazonDescription === "string" ? personalize(markdownToKdpHtml(d.amazonDescription), book).trim() : d.amazonDescription,
      keywords: d.keywords?.map((x) => plain(x) as string),
      subtitles: d.subtitles?.map((x) => plain(x) as string),
      socialPosts: d.socialPosts?.map((p) => ({ ...p, text: plain(p.text) as string })),
      adCopy: d.adCopy && {
        headline: plain(d.adCopy.headline) as string,
        primaryText: plain(d.adCopy.primaryText) as string,
        callToAction: plain(d.adCopy.callToAction) as string,
      },
      emailSequence: d.emailSequence?.map((e) => ({ subject: plain(e.subject) as string, body: plain(e.body) as string })),
    };
    if (JSON.stringify(clean) === JSON.stringify(d)) continue;
    changed++;
    console.log(`- Kit ${k.id} for "${book.title}" (${k.createdAt.toISOString().slice(0, 10)})`);
    console.log(`  blurb before: ${String(d.blurb).slice(0, 100).replace(/\n/g, " ")}`);
    console.log(`  blurb after:  ${String(clean.blurb).slice(0, 100).replace(/\n/g, " ")}`);
    if (APPLY) await db.marketingKit.update({ where: { id: k.id }, data: { data: clean as Prisma.InputJsonValue } });
  }
  console.log(`\n${kits.length} kits checked, ${changed} need cleaning.`);
  console.log(APPLY ? `✓ Updated ${changed} kits.` : "Preview only — nothing was changed. Run again with --apply to save.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
