import "server-only";
import { db } from "../db";
import { CREDIT_COSTS } from "../config";
import { generateJSON } from "../ai";
import { runJob } from "../jobs";
import { AIError } from "../ai/types";
import { fitTweet, LINK_PLACEHOLDER, markdownToKdpHtml, personalize, stripMarkdown } from "../marketing-text";
import { getOwnedBook } from "./ghostwriting";
import { MARKETING_SCHEMA, marketingPrompt, type MarketingKitData } from "./prompts";

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Make sure the AI answer has the right shape (models sometimes drift) and clean every text. */
function normalize(raw: Partial<MarketingKitData>, book: { title: string; authorName: string }): MarketingKitData {
  const plain = (v: unknown) => personalize(stripMarkdown(str(v)), book).trim();
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v : []).map(plain).filter(Boolean).slice(0, max);
  const kit: MarketingKitData = {
    blurb: plain(raw.blurb),
    amazonDescription: personalize(markdownToKdpHtml(str(raw.amazonDescription)), book).trim(),
    keywords: list(raw.keywords, 7),
    categories: list(raw.categories, 3),
    subtitles: list(raw.subtitles, 3).map((s) => s.replace(/^["“]|["”]$/g, "")),
    socialPosts: (Array.isArray(raw.socialPosts) ? raw.socialPosts : [])
      .map((p) => {
        const platform = str(p?.platform) || "Social";
        let text = plain(p?.text);
        if (text && !text.includes(LINK_PLACEHOLDER)) text = `${text}\n\n${LINK_PLACEHOLDER}`;
        if (/^(x|twitter)/i.test(platform)) text = fitTweet(text);
        return { platform, text };
      })
      .filter((p) => p.text)
      .slice(0, 5),
    adCopy: {
      headline: plain(raw.adCopy?.headline),
      primaryText: plain(raw.adCopy?.primaryText),
      callToAction: plain(raw.adCopy?.callToAction) || "Buy now",
    },
    emailSequence: (Array.isArray(raw.emailSequence) ? raw.emailSequence : [])
      .map((e) => ({ subject: plain(e?.subject), body: plain(e?.body) }))
      .filter((e) => e.body)
      .slice(0, 3),
  };
  if (!kit.blurb || kit.keywords.length === 0) throw new AIError("Marketing kit was incomplete", "BAD_OUTPUT");
  return kit;
}

export async function generateMarketingKit(userId: string, bookId: string) {
  const owned = await getOwnedBook(userId, bookId);
  // Author name from the Manuscript page; if it is not filled in yet, the account name
  const account = owned.authorName ? null : await db.user.findUnique({ where: { id: userId }, select: { name: true } });
  const book = { ...owned, authorName: owned.authorName || account?.name || "" };
  const chapters = await db.chapter.findMany({ where: { bookId }, orderBy: { number: "asc" }, select: { number: true, title: true, summary: true } });
  const outline = chapters.map((c) => `${c.number}. ${c.title} — ${c.summary}`).join("\n");

  return runJob(
    { userId, bookId, type: "marketing.kit", cost: CREDIT_COSTS["marketing.kit"], description: `Marketing kit: ${book.title}` },
    async () => {
      const { data, provider } = await generateJSON<Partial<MarketingKitData>>({ prompt: marketingPrompt(book, outline), schema: MARKETING_SCHEMA });
      const kit = normalize(data, book);
      const saved = await db.marketingKit.create({ data: { userId, bookId, data: kit } });
      return { result: saved, provider, preview: kit.blurb };
    },
  );
}
