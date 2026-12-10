/** All AI prompts in one place, so they are easy to improve. */

type BookInfo = { title: string; genre: string; audience: string; idea: string };

const bookBlock = (b: BookInfo) =>
  `Title: ${b.title}\nGenre: ${b.genre}\nTarget audience: ${b.audience}\nCore idea: ${b.idea}`;

export const GHOSTWRITER_SYSTEM =
  "You are an award-winning professional ghostwriter. You write vivid, original, publish-ready prose that fits the genre and audience. Never mention that you are an AI.";

export function outlinePrompt(b: BookInfo, chapterCount: number) {
  return `Create a book outline with exactly ${chapterCount} chapters for this book.

${bookBlock(b)}

Return ONLY a JSON object in this exact shape:
{"chapters":[{"title":"Chapter title (no 'Chapter 1:' prefix)","summary":"3-5 sentences describing what happens / what is covered in this chapter"}]}`;
}

export function chapterPrompt(opts: {
  book: BookInfo;
  outline: { number: number; title: string; summary: string }[];
  chapter: { number: number; title: string; summary: string };
  previousEnding?: string;
  targetWords: number;
  instructions?: string;
}) {
  const outline = opts.outline.map((c) => `${c.number}. ${c.title} — ${c.summary}`).join("\n");
  return `Write Chapter ${opts.chapter.number}: "${opts.chapter.title}" of this book.

${bookBlock(opts.book)}

Full outline:
${outline}

This chapter should cover: ${opts.chapter.summary}
${opts.previousEnding ? `\nThe previous chapter ended like this (continue smoothly, don't repeat it):\n"""${opts.previousEnding}"""\n` : ""}${opts.instructions ? `\nExtra instructions from the author: ${opts.instructions}\n` : ""}
Rules:
- Length: ${Math.round(opts.targetWords * 0.85)}–${Math.round(opts.targetWords * 1.15)} words. Never go over ${Math.round(opts.targetWords * 1.2)} words.
- Plain text only. Separate paragraphs with a blank line. No markdown headings, no "Chapter X" title line, no notes before or after.
- Stay consistent with the outline, characters, tone and audience.`;
}

export const EDIT_MODES = {
  proofread: {
    label: "Proofread",
    description: "Fix spelling, grammar and punctuation only.",
    system: "You are a meticulous professional proofreader.",
    prompt: (text: string) =>
      `Proofread the text below. Fix ONLY spelling, grammar, punctuation and typos. Do not change the style, wording or meaning. Keep paragraph breaks. Return ONLY the corrected text, nothing else.\n\n"""\n${text}\n"""`,
  },
  line: {
    label: "Line edit",
    description: "Improve flow, clarity and style sentence by sentence.",
    system: "You are a senior line editor at a top publishing house.",
    prompt: (text: string) =>
      `Line-edit the text below: improve clarity, rhythm, word choice and flow sentence by sentence, remove repetition and weak phrasing, while keeping the author's voice, meaning and plot. Keep paragraph breaks. Return ONLY the edited text, nothing else.\n\n"""\n${text}\n"""`,
  },
  developmental: {
    label: "Developmental feedback",
    description: "Big-picture notes: structure, pacing, characters, clarity.",
    system: "You are an experienced developmental editor giving kind but honest, specific feedback.",
    prompt: (text: string) =>
      `Give developmental editing feedback on the text below. Use these sections with short headings:\n1. Overall impression\n2. Strengths\n3. Structure & pacing\n4. Characters / voice (or argument & clarity for non-fiction)\n5. Top 5 specific, actionable improvements (quote the passage where helpful)\nUse plain text with simple "- " bullet points.\n\n"""\n${text}\n"""`,
  },
} as const;

export type EditMode = keyof typeof EDIT_MODES;

export function marketingPrompt(b: BookInfo, outline: string) {
  return `You are a bestselling book marketer who knows Amazon KDP inside out. Create a complete marketing kit for this book.

${bookBlock(b)}

Chapters:
${outline || "(no outline yet — use the idea)"}

Return ONLY a JSON object in this exact shape:
{
  "blurb": "back-cover blurb, 120-180 words, with a strong hook",
  "amazonDescription": "Amazon product description, 200-300 words. Use simple HTML allowed by KDP: <b>, <i>, <br>, <ul><li>",
  "keywords": ["exactly 7 KDP keyword phrases, each 2-5 words, what readers actually type"],
  "categories": ["exactly 3 Amazon Kindle store category paths that fit best, e.g. Kindle eBooks > Literature & Fiction > Women's Fiction"],
  "socialPosts": [{"platform":"Instagram|Facebook|X|TikTok|LinkedIn","text":"post with emojis + hashtags"}],
  "adCopy": {"headline":"short ad headline","primaryText":"ad body, 2-4 sentences","callToAction":"button text"},
  "emailSequence": [{"subject":"...","body":"email body, 120-200 words"}]
}
socialPosts must have exactly 5 items. emailSequence must have exactly 3 emails: 1) announcement / pre-launch, 2) launch day, 3) last-chance / reviews request.`;
}

export type MarketingKitData = {
  blurb: string;
  amazonDescription: string;
  keywords: string[];
  categories?: string[]; // added later — older kits may not have it
  socialPosts: { platform: string; text: string }[];
  adCopy: { headline: string; primaryText: string; callToAction: string };
  emailSequence: { subject: string; body: string }[];
};

/* JSON Schemas — make the AI return exactly these shapes. */
const str = { type: "string" };

export const OUTLINE_SCHEMA = {
  type: "object",
  properties: {
    chapters: {
      type: "array",
      items: { type: "object", properties: { title: str, summary: str }, required: ["title", "summary"] },
    },
  },
  required: ["chapters"],
};

export const MARKETING_SCHEMA = {
  type: "object",
  properties: {
    blurb: str,
    amazonDescription: str,
    keywords: { type: "array", items: str },
    categories: { type: "array", items: str },
    socialPosts: { type: "array", items: { type: "object", properties: { platform: str, text: str }, required: ["platform", "text"] } },
    adCopy: { type: "object", properties: { headline: str, primaryText: str, callToAction: str }, required: ["headline", "primaryText", "callToAction"] },
    emailSequence: { type: "array", items: { type: "object", properties: { subject: str, body: str }, required: ["subject", "body"] } },
  },
  required: ["blurb", "amazonDescription", "keywords", "categories", "socialPosts", "adCopy", "emailSequence"],
};
