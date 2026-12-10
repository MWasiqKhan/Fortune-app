/**
 * ============================================================
 *  FORTUNE PUBLISHERS — PRICES & CREDIT COSTS (edit only here)
 * ============================================================
 * Change any number below and restart the app. Nothing else needs editing.
 */

export const SIGNUP_BONUS_CREDITS = 50;

/** Credits charged for each AI action. */
export const CREDIT_COSTS = {
  "ghostwriting.outline": 10, // generate a book outline
  "ghostwriting.chapter": 20, // generate (or regenerate) one chapter
  "editing.per1000Words": 5, // editing price per 1,000 words (rounded up)
  "marketing.kit": 15, // full marketing kit
  "publishing.export": 5, // export book to .docx / .md

  "design.cover": 25, // AI cover artwork (one image)
  "publishing.epubPdf": 10, // build EPUB + print interior PDF + print cover PDF
  "audiobook.perChapter": 40, // narrate one chapter to MP3
  "audiobook.preview": 1, // short voice sample

  // ---- Phase 3 (not live yet — placeholder so the layer is ready) ----
  "illustration.image": 15,
} as const;

export type CreditAction = keyof typeof CREDIT_COSTS;

/** Editing cost = 5 credits for every started 1,000 words (minimum 1 block). */
export function editingCost(wordCount: number) {
  return Math.max(1, Math.ceil(wordCount / 1000)) * CREDIT_COSTS["editing.per1000Words"];
}

/** Longest text a user can send to the editor in one go. */
export const EDITING_MAX_WORDS = 8000;

/** How long each AI-written chapter should be (approx. words). */
export const CHAPTER_TARGET_WORDS = 1800;

/** Default number of chapters suggested for a new outline. */
export const DEFAULT_CHAPTER_COUNT = 10;

export type Plan = {
  id: string;
  name: string;
  priceUsd: number; // monthly price; 0 = free
  monthlyCredits: number;
  features: string[];
  highlight?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    priceUsd: 0,
    monthlyCredits: 0,
    features: [`${SIGNUP_BONUS_CREDITS} free credits on signup`, "Ghostwriting, Editing, Marketing", "Export to .docx / .md"],
  },
  {
    id: "starter",
    name: "Starter",
    priceUsd: 9,
    monthlyCredits: 500,
    features: ["500 credits every month", "≈ 20 chapters / month", "All Phase 1 services"],
  },
  {
    id: "pro",
    name: "Pro",
    priceUsd: 29,
    monthlyCredits: 2000,
    features: ["2,000 credits every month", "≈ 1–2 full books / month", "All Phase 1 services"],
    highlight: true,
  },
  {
    id: "business",
    name: "Business",
    priceUsd: 79,
    monthlyCredits: 6000,
    features: ["6,000 credits every month", "For agencies & power authors", "All Phase 1 services"],
  },
];

export type TopupPack = { id: string; credits: number; priceUsd: number };

export const TOPUP_PACKS: TopupPack[] = [
  { id: "topup_200", credits: 200, priceUsd: 5 },
  { id: "topup_500", credits: 500, priceUsd: 10 },
  { id: "topup_1500", credits: 1500, priceUsd: 25 },
];

export function getPlan(id: string | null | undefined) {
  return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

export function getTopup(id: string) {
  return TOPUP_PACKS.find((p) => p.id === id);
}

/** Which services are switched on. Flip to true when a Phase 2/3 service is built. */
export const SERVICES = {
  ghostwriting: { name: "Ghostwriting", live: true, href: "/books" },
  editing: { name: "Editing", live: true, href: "/editing" },
  marketing: { name: "Marketing", live: true, href: "/books" },
  design: { name: "Cover Design", live: true, href: "/books" },
  publishing: { name: "EPUB / Print PDF", live: true, href: "/books" },
  audiobook: { name: "Audiobook Narration", live: true, href: "/books" },
  illustration: { name: "Book Illustration", live: false, href: "#" },
} as const;

/** Print book sizes offered (inches). All are standard Amazon KDP paperback trim sizes. */
export const TRIM_SIZES = {
  "5x8": { label: '5" × 8" (novels)', width: 5, height: 8 },
  "5.5x8.5": { label: '5.5" × 8.5" (most popular)', width: 5.5, height: 8.5 },
  "6x9": { label: '6" × 9" (non-fiction)', width: 6, height: 9 },
} as const;
export type TrimSize = keyof typeof TRIM_SIZES;

/** Book fonts for the print PDF / EPUB (files in assets/fonts, free OFL licence). */
export const BOOK_FONTS = {
  crimson: { label: "Crimson Text (classic)", regular: "CrimsonText-Regular.ttf", italic: "CrimsonText-Italic.ttf", bold: "CrimsonText-Bold.ttf", css: "'Crimson Text', Georgia, serif" },
  gentium: { label: "Gentium Book (readable)", regular: "GentiumBookPlus-Regular.ttf", italic: "GentiumBookPlus-Italic.ttf", bold: "GentiumBookPlus-Bold.ttf", css: "'Gentium Book Plus', Georgia, serif" },
} as const;
export type BookFont = keyof typeof BOOK_FONTS;

/** Narrator voices. Each maps to a voice of every speech provider. */
export const NARRATOR_VOICES = [
  { id: "warm_female", label: "Warm female", gemini: "Kore", openai: "coral" },
  { id: "calm_female", label: "Calm female", gemini: "Aoede", openai: "shimmer" },
  { id: "bright_female", label: "Bright female", gemini: "Leda", openai: "nova" },
  { id: "deep_male", label: "Deep male", gemini: "Charon", openai: "onyx" },
  { id: "friendly_male", label: "Friendly male", gemini: "Puck", openai: "echo" },
  { id: "storyteller_male", label: "Storyteller male", gemini: "Orus", openai: "ash" },
] as const;
export type NarratorVoiceId = (typeof NARRATOR_VOICES)[number]["id"];

/** Art styles offered for AI cover artwork. */
export const COVER_STYLES = [
  { id: "illustrated", label: "Illustrated / painterly", prompt: "rich digital painting, painterly brushwork, cinematic lighting" },
  { id: "photo", label: "Photographic", prompt: "high-end cinematic photograph, shallow depth of field, professional color grading" },
  { id: "minimal", label: "Minimal / modern", prompt: "minimalist modern graphic design, bold simple shapes, lots of negative space, flat colors" },
  { id: "dark", label: "Dark & moody", prompt: "dark moody atmosphere, dramatic shadows, high contrast, mysterious" },
  { id: "watercolor", label: "Watercolor / soft", prompt: "soft watercolor illustration, gentle textures, pastel tones" },
  { id: "vintage", label: "Vintage / classic", prompt: "vintage classic book illustration, engraved texture, muted retro palette" },
] as const;
