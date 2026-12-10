import "server-only";
import { db } from "../db";
import { CREDIT_COSTS } from "../config";
import { generateJSON } from "../ai";
import { runJob } from "../jobs";
import { AIError } from "../ai/types";
import { getOwnedBook } from "./ghostwriting";
import { MARKETING_SCHEMA, marketingPrompt, type MarketingKitData } from "./prompts";

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Make sure the AI answer has the right shape (models sometimes drift). */
function normalize(raw: Partial<MarketingKitData>): MarketingKitData {
  const kit: MarketingKitData = {
    blurb: str(raw.blurb),
    amazonDescription: str(raw.amazonDescription),
    keywords: (Array.isArray(raw.keywords) ? raw.keywords : []).map(str).filter(Boolean).slice(0, 7),
    categories: (Array.isArray(raw.categories) ? raw.categories : []).map(str).filter(Boolean).slice(0, 3),
    socialPosts: (Array.isArray(raw.socialPosts) ? raw.socialPosts : [])
      .map((p) => ({ platform: str(p?.platform) || "Social", text: str(p?.text) }))
      .filter((p) => p.text)
      .slice(0, 5),
    adCopy: {
      headline: str(raw.adCopy?.headline),
      primaryText: str(raw.adCopy?.primaryText),
      callToAction: str(raw.adCopy?.callToAction) || "Buy now",
    },
    emailSequence: (Array.isArray(raw.emailSequence) ? raw.emailSequence : [])
      .map((e) => ({ subject: str(e?.subject), body: str(e?.body) }))
      .filter((e) => e.body)
      .slice(0, 3),
  };
  if (!kit.blurb || kit.keywords.length === 0) throw new AIError("Marketing kit was incomplete", "BAD_OUTPUT");
  return kit;
}

export async function generateMarketingKit(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const chapters = await db.chapter.findMany({ where: { bookId }, orderBy: { number: "asc" }, select: { number: true, title: true, summary: true } });
  const outline = chapters.map((c) => `${c.number}. ${c.title} — ${c.summary}`).join("\n");

  return runJob(
    { userId, bookId, type: "marketing.kit", cost: CREDIT_COSTS["marketing.kit"], description: `Marketing kit: ${book.title}` },
    async () => {
      const { data, provider } = await generateJSON<Partial<MarketingKitData>>({ prompt: marketingPrompt(book, outline), schema: MARKETING_SCHEMA });
      const kit = normalize(data);
      const saved = await db.marketingKit.create({ data: { userId, bookId, data: kit } });
      return { result: saved, provider, preview: kit.blurb };
    },
  );
}
