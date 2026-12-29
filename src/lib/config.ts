/**
 * ============================================================
 *  FORTUNE PUBLISHERS — PRICES & CREDIT COSTS (edit only here)
 * ============================================================
 * Change any number below and restart the app. Nothing else needs editing:
 * the pricing page, landing page, plan texts and every service read from here.
 */

export const SIGNUP_BONUS_CREDITS = 50;

/** Credits charged for each AI action. */
export const CREDIT_COSTS = {
  "ghostwriting.outline": 10, // generate a book outline
  "ghostwriting.chapter": 20, // generate (or regenerate) one chapter
  "ghostwriting.storyBible": 5, // build the Story Bible from already-written chapters (free with a new outline)
  "ghostwriting.continuity": 5, // AI continuity check of the whole book
  "editing.per1000Words": 5, // editing price per 1,000 words (rounded up)
  "marketing.kit": 15, // full marketing kit
  "publishing.export": 5, // export book to .docx / .md

  "design.cover": 25, // AI cover artwork (two designs to pick from)
  "publishing.epubPdf": 10, // build EPUB + print interior PDF + print cover PDF
  "audiobook.per1000Chars": 3, // narration price per 1,000 characters of chapter text (rounded up)
  "audiobook.minPerChapter": 10, // narration never costs less than this per chapter
  "audiobook.preview": 1, // short voice sample

  // Illustrations (pictures inside the book)
  "illustration.draft": 8, // one scene picture, draft quality (faster, cheaper — good for trying ideas)
  "illustration.final": 15, // one scene picture, final high quality (for the printed book)
  "illustration.character": 15, // one character reference image (keeps the character looking the same)
  "illustration.scenes": 2, // suggest one scene per chapter from the chapter text
} as const;

export type CreditAction = keyof typeof CREDIT_COSTS;

/** Editing cost = 5 credits for every started 1,000 words (minimum 1 block). */
export function editingCost(wordCount: number) {
  return Math.max(1, Math.ceil(wordCount / 1000)) * CREDIT_COSTS["editing.per1000Words"];
}

/** Audiobook cost for one chapter = 3 credits per started 1,000 characters, at least 10. */
export function audiobookCost(charCount: number) {
  return Math.max(CREDIT_COSTS["audiobook.minPerChapter"], Math.ceil(charCount / 1000) * CREDIT_COSTS["audiobook.per1000Chars"]);
}

/** Longest text a user can send to the editor in one go. */
export const EDITING_MAX_WORDS = 8000;
/** A longer uploaded document is edited in parts of about this size, one after another (whole book in one go). */
export const EDITING_PART_WORDS = 3000;
export const EDITING_MAX_TOTAL_WORDS = 120_000;

/** How long each AI-written chapter should be. The AI is allowed about ±15%. */
export const CHAPTER_LENGTHS = {
  picture: { label: "Picture book (12–16 pages, ~50–150 words per page)", words: 100 },
  tiny: { label: "Very short (~700 words — early readers)", words: 700 },
  short: { label: "Short (~1,500 words per chapter)", words: 1500 },
  medium: { label: "Medium (~2,500 words per chapter)", words: 2500 },
  long: { label: "Long (~3,500 words per chapter)", words: 3500 },
} as const;
export type ChapterLength = keyof typeof CHAPTER_LENGTHS;
export const DEFAULT_CHAPTER_LENGTH: ChapterLength = "medium";
export const chapterLength = (id: string | null | undefined) =>
  CHAPTER_LENGTHS[(id ?? "") as ChapterLength] ?? CHAPTER_LENGTHS[DEFAULT_CHAPTER_LENGTH];

/**
 * Picture books (Children 5–8): 12–16 pages (spreads) of ~50–150 words, about 500–1,000 words in
 * total, one full-page illustration per spread. The app says "pages" instead of "chapters" for them.
 */
export const PICTURE_BOOK = { minPages: 12, maxPages: 16, defaultPages: 14, minWords: 50, maxWords: 150, audiences: ["children"] as string[] };
export const isPictureBook = (b: { chapterLength?: string | null }) => b.chapterLength === "picture";
/** Lengths that suit this audience (the picture book only for young children). */
export const lengthAllowed = (length: string, audience: string) => length !== "picture" || PICTURE_BOOK.audiences.includes(audience);
/** "chapter" or "page" — the word for one part of this book. */
export const unitWords = (b: { chapterLength?: string | null }) =>
  isPictureBook(b) ? { one: "page", many: "pages", One: "Page", Many: "Pages" } : { one: "chapter", many: "chapters", One: "Chapter", Many: "Chapters" };

/** Who the book is for. `guidance` is sent to the AI with every prompt about the book. */
export const AUDIENCES = [
  {
    id: "children",
    label: "Children (5–8)",
    guidance:
      "Children aged 5–8 (often read aloud by a parent). Simple, concrete words and short sentences, warm and playful tone, gentle tension only. No violence, gore, romance, swearing or frightening detail.",
  },
  {
    id: "middle_grade",
    label: "Middle Grade (8–12)",
    guidance:
      "Middle-grade readers aged 8–12. Clear, lively language, a young protagonist, age-appropriate themes and humour. No graphic violence, no swearing, romance limited to friendship or a light crush.",
  },
  {
    id: "young_adult",
    label: "Young Adult (13–18)",
    guidance:
      "Teen readers aged 13–18. An authentic teen voice and a teen protagonist; serious themes are fine when handled with care. No explicit sexual content, only very mild swearing.",
  },
  {
    id: "adult",
    label: "Adult",
    guidance: "Adult readers. Full vocabulary and the themes and depth expected for the genre.",
  },
] as const;
export type AudienceId = (typeof AUDIENCES)[number]["id"];
export const getAudience = (id: string) => AUDIENCES.find((a) => a.id === id);
/** Label for display. Older books stored free text — show it as it is. */
export const audienceLabel = (id: string) => getAudience(id)?.label ?? id;

/** Default number of chapters suggested for a new outline. */
export const DEFAULT_CHAPTER_COUNT = 10;

/**
 * A "typical full book", used for the "≈ X books / month" text on plans:
 * outline + 10 chapters + AI cover + publishing files + marketing kit (audiobook not included).
 */
export const TYPICAL_BOOK_CHAPTERS = 10;
export const TYPICAL_BOOK_CREDITS =
  CREDIT_COSTS["ghostwriting.outline"] +
  TYPICAL_BOOK_CHAPTERS * CREDIT_COSTS["ghostwriting.chapter"] +
  CREDIT_COSTS["design.cover"] +
  CREDIT_COSTS["publishing.epubPdf"] +
  CREDIT_COSTS["marketing.kit"];

/** Every credit cost, as shown to customers (pricing page + landing page). */
export const PRICE_LIST: { service: string; action: string; cost: string }[] = [
  { service: "Ghostwriting", action: "Book outline", cost: `${CREDIT_COSTS["ghostwriting.outline"]}` },
  { service: "Ghostwriting", action: "Write or rewrite 1 chapter", cost: `${CREDIT_COSTS["ghostwriting.chapter"]}` },
  { service: "Ghostwriting", action: "Story Bible (free with a new outline; from written chapters)", cost: `${CREDIT_COSTS["ghostwriting.storyBible"]}` },
  { service: "Ghostwriting", action: "Continuity check of the whole book", cost: `${CREDIT_COSTS["ghostwriting.continuity"]}` },
  { service: "Editing", action: "Proofread, line edit or feedback", cost: `${CREDIT_COSTS["editing.per1000Words"]} per 1,000 words` },
  { service: "Cover design", action: "AI cover (2 designs to choose from)", cost: `${CREDIT_COSTS["design.cover"]}` },
  { service: "Cover design", action: "Upload your own picture", cost: "Free" },
  { service: "Publishing files", action: "Ebook EPUB + print PDF + print cover PDF", cost: `${CREDIT_COSTS["publishing.epubPdf"]}` },
  { service: "Publishing files", action: "Quick export (.docx / .md)", cost: `${CREDIT_COSTS["publishing.export"]}` },
  { service: "Marketing", action: "Full marketing kit", cost: `${CREDIT_COSTS["marketing.kit"]}` },
  { service: "Illustrations", action: "Character reference image", cost: `${CREDIT_COSTS["illustration.character"]}` },
  { service: "Illustrations", action: "Scene picture — draft / final quality", cost: `${CREDIT_COSTS["illustration.draft"]} / ${CREDIT_COSTS["illustration.final"]}` },
  { service: "Illustrations", action: "Suggest scenes from your chapters", cost: `${CREDIT_COSTS["illustration.scenes"]}` },
  {
    service: "Audiobook",
    action: "Narrate a chapter",
    cost: `${CREDIT_COSTS["audiobook.per1000Chars"]} per 1,000 characters (min ${CREDIT_COSTS["audiobook.minPerChapter"]})`,
  },
  { service: "Audiobook", action: "Narrator voice sample", cost: `${CREDIT_COSTS["audiobook.preview"]}` },
];

export type Plan = {
  id: string;
  name: string;
  priceUsd: number; // monthly price; 0 = free
  monthlyCredits: number;
  features: string[];
  highlight?: boolean;
};

const ALL_SERVICES_TEXT = "Writing, editing, covers, publishing files, marketing & audiobooks";

/** "≈ 7 full books / month*" — always calculated from the costs above. */
function booksPerMonth(credits: number) {
  const n = Math.floor(credits / TYPICAL_BOOK_CREDITS);
  if (n < 1) return `≈ ${Math.floor(credits / CREDIT_COSTS["ghostwriting.chapter"])} chapters / month`;
  return `≈ ${n} full book${n === 1 ? "" : "s"} / month*`;
}

function paidPlan(p: Omit<Plan, "features">, extra: string[] = []): Plan {
  return {
    ...p,
    features: [`${p.monthlyCredits.toLocaleString("en-US")} credits every month`, booksPerMonth(p.monthlyCredits), ALL_SERVICES_TEXT, ...extra],
  };
}

export const PLANS: Plan[] = [
  {
    id: "free",
    name: "Free",
    priceUsd: 0,
    monthlyCredits: 0,
    features: [
      `${SIGNUP_BONUS_CREDITS} free credits on signup`,
      `Enough for an outline + ${Math.floor((SIGNUP_BONUS_CREDITS - CREDIT_COSTS["ghostwriting.outline"]) / CREDIT_COSTS["ghostwriting.chapter"])} chapters`,
      "Try every service",
    ],
  },
  paidPlan({ id: "starter", name: "Starter", priceUsd: 9, monthlyCredits: 500 }),
  paidPlan({ id: "pro", name: "Pro", priceUsd: 29, monthlyCredits: 2000, highlight: true }),
  paidPlan({ id: "business", name: "Business", priceUsd: 79, monthlyCredits: 6000 }, ["For agencies & power authors"]),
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
  ghostwriting: {
    name: "Ghostwriting",
    icon: "✍️",
    live: true,
    href: "/books",
    text: "Turn an idea into an outline, then write each chapter with AI at the length you choose. Edit and regenerate anytime.",
  },
  editing: {
    name: "Editing",
    icon: "🔍",
    live: true,
    href: "/editing",
    text: "Proofreading, line editing and developmental feedback, with every change highlighted. Apply edits straight to your chapter.",
  },
  design: {
    name: "Cover design",
    icon: "🎨",
    live: true,
    href: "/books",
    text: "AI cover artwork or your own picture, with your title and name added in the cover editor.",
  },
  publishing: {
    name: "Publishing files",
    icon: "📦",
    live: true,
    href: "/books",
    text: "Kindle-ready EPUB, print interior PDF and full-wrap paperback cover, plus a step-by-step Amazon KDP guide.",
  },
  marketing: {
    name: "Marketing",
    icon: "📣",
    live: true,
    href: "/books",
    text: "Blurb, Amazon description, 7 KDP keywords, categories, social posts, ad copy and a launch email sequence.",
  },
  audiobook: {
    name: "Audiobook",
    icon: "🎧",
    live: true,
    href: "/books",
    text: "One AI narrator reads your whole book — download an MP3 per chapter.",
  },
  illustration: {
    name: "Illustrations",
    icon: "🖼️",
    live: true,
    href: "/illustrations",
    text: "Pictures for every chapter in one art style, with characters that look the same on every page — placed in your ebook and print book.",
  },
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

/** Art styles for illustrations — chosen once per book and used for EVERY picture. */
export const ILLUSTRATION_STYLES = [
  { id: "watercolor_kids", label: "Watercolor children's book", prompt: "soft watercolor children's book illustration, gentle washes, visible paper texture, warm friendly colours" },
  { id: "soft_digital", label: "Soft digital painting", prompt: "soft digital painting, smooth brushwork, warm cinematic light, storybook feel" },
  { id: "ink_sketch", label: "Ink sketch", prompt: "black ink line sketch with light cross-hatching on cream paper, classic book illustration" },
  { id: "painterly", label: "Painterly", prompt: "rich painterly oil-paint illustration, visible brush strokes, deep colours" },
  { id: "flat_vector", label: "Flat vector", prompt: "clean flat vector illustration, simple shapes, bold flat colours, no gradients" },
  { id: "realistic", label: "Realistic", prompt: "realistic detailed illustration, natural lighting, lifelike proportions" },
] as const;
export type IllustrationStyleId = (typeof ILLUSTRATION_STYLES)[number]["id"];
export const illustrationStyle = (id: string | null | undefined) => ILLUSTRATION_STYLES.find((s) => s.id === id) ?? ILLUSTRATION_STYLES[0];

/** Where a picture goes in the book. */
export const ILLUSTRATION_PLACEMENTS = {
  after_title: "Under the chapter title",
  full_page_before: "Full page before the chapter",
  none: "Not in the book (just keep it)",
} as const;
export type IllustrationPlacement = keyof typeof ILLUSTRATION_PLACEMENTS;

/** Length choices for the book forms; `only` = the audiences a length is offered for. */
export const lengthOptions = () =>
  Object.entries(CHAPTER_LENGTHS).map(([id, l]) => ({ id, label: l.label, ...(id === "picture" ? { only: PICTURE_BOOK.audiences } : {}) }));

/**
 * Standalone services (Stage 4): one service on the author's OWN book, without the AI writing it.
 * `next` = the book page to open after the book is created; `file` = a manuscript upload is needed.
 */
export const STANDALONE_SERVICES = [
  { id: "import", tag: "Import", name: "Import my manuscript", file: true, next: "", price: "Free", text: "Upload your finished book (.docx, .txt or .md). It is split into chapters — then use any service on it." },
  { id: "formatting", tag: "Format", name: "Formatting only", file: true, next: "/manuscript", price: `${CREDIT_COSTS["publishing.epubPdf"]} credits for the files`, text: "Your manuscript as a properly formatted book — download a print-ready PDF, a formatted Word file and an EPUB: trim size, font, title & copyright pages, contents, running headers." },
  { id: "coverfiles", tag: "Design", name: "Format my own cover", file: false, next: "/cover?mode=own", price: "Free", text: "Already have a cover? Upload it and get the Kindle ebook cover plus print-ready full-wrap covers for Amazon KDP and IngramSpark." },
  { id: "cover", tag: "Design", name: "Cover only", file: false, next: "/cover", price: `${CREDIT_COSTS["design.cover"]} credits (AI) · own picture free`, text: "A cover for a book you wrote yourself: AI artwork or your own picture, with your title and name." },
  { id: "audiobook", tag: "Listen", name: "Audiobook only", file: true, next: "/audiobook", price: `${CREDIT_COSTS["audiobook.per1000Chars"]} credits per 1,000 characters`, text: "An AI narrator reads your manuscript — one MP3 per chapter, one voice for the whole book." },
  { id: "marketing", tag: "Launch", name: "Marketing only", file: false, next: "/marketing", price: `${CREDIT_COSTS["marketing.kit"]} credits`, text: "Blurb, Amazon description, 7 KDP keywords, categories, social posts, ads and launch emails for your book." },
  { id: "editing", tag: "Polish", name: "Proofreading / editing only", file: false, next: "", href: "/editing?source=docx", price: `${CREDIT_COSTS["editing.per1000Words"]} credits per 1,000 words`, text: "Upload your .docx, proofread or line edit it with every change shown, then download the corrected Word file." },
  { id: "kdp", tag: "Publish", name: "Amazon KDP prep", file: true, next: "/publish", price: `${CREDIT_COSTS["publishing.epubPdf"]} credits for the files`, text: "Kindle EPUB, print-ready interior PDF, full-wrap cover, copy-paste Amazon details and a KDP step-by-step guide." },
] as const;
export type StandaloneServiceId = (typeof STANDALONE_SERVICES)[number]["id"];

/** The 8 service cards (dashboard, services hub, landing page). Prices come from CREDIT_COSTS. */
export const SERVICE_CARDS = [
  { tag: "Write", name: "Ghostwriting", href: "/books/new", text: "Idea → outline → chapters, at the length you choose.", price: `From ${CREDIT_COSTS["ghostwriting.outline"]} credits` },
  { tag: "Polish", name: "Editing", href: "/editing", text: "Proofread, line edit or feedback, with every change shown.", price: `${CREDIT_COSTS["editing.per1000Words"]} credits / 1,000 words` },
  { tag: "Format", name: "Manuscript & format", href: "/services/start?service=formatting", text: "Trim size, font, title and copyright pages, contents.", price: "Free · files " + CREDIT_COSTS["publishing.epubPdf"] + " credits" },
  { tag: "Design", name: "Cover design", href: "/services/start?service=cover", text: "AI artwork, your own picture — or format a cover you already have for KDP, IngramSpark and ebook.", price: `${CREDIT_COSTS["design.cover"]} credits · own picture free` },
  { tag: "Illustrate", name: "Illustrations", href: "/illustrations", text: "One art style, characters that look the same on every page.", price: `From ${CREDIT_COSTS["illustration.draft"]} credits` },
  { tag: "Listen", name: "Audiobook", href: "/services/start?service=audiobook", text: "One AI narrator reads your book — an MP3 per chapter.", price: `${CREDIT_COSTS["audiobook.per1000Chars"]} credits / 1,000 characters` },
  { tag: "Launch", name: "Marketing kit", href: "/services/start?service=marketing", text: "Blurb, Amazon description, keywords, posts, ads, emails.", price: `${CREDIT_COSTS["marketing.kit"]} credits` },
  { tag: "Publish", name: "Amazon KDP files", href: "/services/start?service=kdp", text: "Kindle EPUB, print PDF, wrap cover and a KDP guide.", price: `${CREDIT_COSTS["publishing.epubPdf"]} credits` },
] as const;

/** Rough printed page count for display (≈ 250 words per page; the real count comes from the PDF build). */
export const estimatePages = (words: number) => Math.max(1, Math.round(words / 250));
