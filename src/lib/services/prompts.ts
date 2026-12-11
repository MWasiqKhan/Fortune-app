/** All AI prompts in one place, so they are easy to improve. */
import { getAudience, isPictureBook, PICTURE_BOOK } from "../config";
import { readStoryBible, STORY_BIBLE_JSON_SCHEMA, storyBiblePrompt, type StoryBible } from "../story-bible";

export type BookInfo = {
  title: string;
  genre: string;
  audience: string;
  audienceNote?: string;
  idea: string;
  authorName?: string;
  storyBible?: unknown; // saved JSON — read with readStoryBible
  chapterLength?: string | null; // "picture" = picture book (pages instead of chapters)
};

/** Audience + reading-level rules. Older books have free-text audiences — use them as they are. */
export const audienceText = (b: BookInfo) => {
  const a = getAudience(b.audience);
  const base = a ? `${a.label}. ${a.guidance}` : b.audience;
  return b.audienceNote?.trim() ? `${base} More about the readers: ${b.audienceNote.trim()}` : base;
};

/** Book facts for every prompt — includes the Story Bible (exact names) when the book has one. */
const bookBlock = (b: BookInfo) => {
  const bible = storyBiblePrompt(readStoryBible(b.storyBible));
  return `Title: ${b.title}\nGenre: ${b.genre}\nAudience and reading level: ${audienceText(b)}\nSynopsis / core idea: ${b.idea}${bible ? `\n\n${bible}` : ""}`;
};

/** The author's names are final (Round 3 B.2) — said in every prompt that names characters. */
const AUTHOR_NAMES_RULE = `NAMES: every name the author wrote in the idea is FINAL. Use it exactly as written — never lengthen it, add a surname or swap it for another name (if the idea says "Pip", the character is "Pip", not "Pipwick"; if it says "Owl", the owl is called "Owl").
Never create a second character for one the author already described (one owl called "Owl" — not "Owl" plus another named owl).
Characters the idea describes WITHOUT a name stay unnamed (e.g. "the star", "the fireflies"); only give a name to a new minor character the story really needs.`;

export const GHOSTWRITER_SYSTEM =
  "You are an award-winning professional ghostwriter. You write vivid, original, publish-ready prose that fits the genre and audience, and you keep the reading level steady from the first chapter to the last. Never mention that you are an AI.";

/** Extra rules for picture books: the "chapters" are the pages (spreads) of the book. */
const pictureBookOutline = (pages: number) => `
This is a PICTURE BOOK with exactly ${pages} pages (spreads). Each entry in "chapters" is ONE page: one clear moment an illustrator can draw as one full-page picture.
- summary: 1–2 sentences — what happens on this page and what the picture shows
- title: a short label for the page (2–5 words; it is not printed in the book)
- The whole story is told in about 500–1,000 words: a simple beginning, middle and end, with a page-turn on every page.
`;

export function outlinePrompt(b: BookInfo, chapterCount: number) {
  return `Create a book outline with exactly ${chapterCount} ${isPictureBook(b) ? "pages" : "chapters"} for this book.

${bookBlock(b)}
${isPictureBook(b) ? pictureBookOutline(chapterCount) : ""}
The story (or argument) must build across the chapters: each chapter moves things forward and raises the stakes, the climax comes near the end, and only the last chapter resolves everything.
Every chapter must suit the audience and reading level above.

Also write the STORY BIBLE: the fixed facts every chapter must follow.
- characters: every important character with ONE fixed name (exactly the name used in the text), role, age, key facts, relationships
- places: the town / city and the key locations, each with one fixed name
- facts: the key facts and timeline (what happened before the story, important objects and their names, rules of the world)
- tone, and pointOfView (e.g. "third person past tense, following Maya")
${AUTHOR_NAMES_RULE}
${readStoryBible(b.storyBible) ? "Keep every name from the existing Story Bible above exactly as it is.\n" : ""}Use the same names in the chapter summaries.

Return ONLY a JSON object in this exact shape:
{"storyBible":{"characters":[{"name":"","role":"","age":"","facts":"","relationships":""}],"places":[{"name":"","description":""}],"facts":[""],"tone":"","pointOfView":""},
 "chapters":[{"title":"Chapter title (no 'Chapter 1:' prefix)","summary":"3-5 sentences describing what happens / what is covered in this chapter"}]}`;
}

/** For books written before the Story Bible existed: build it from the chapters that are already written. */
export function storyBibleFromChaptersPrompt(b: BookInfo, chapters: { number: number; title: string; text: string }[]) {
  return `Build the STORY BIBLE for this book from its chapters: the fixed names and facts every chapter must follow.

${bookBlock({ ...b, storyBible: null })}

${chapters.map((c) => `--- Chapter ${c.number}: ${c.title} ---\n${c.text}`).join("\n\n")}

Rules:
- One entry per character / place, with the name used in the FIRST chapter it appears in — except that a name the author wrote in the idea always wins.
${AUTHOR_NAMES_RULE}
- If the chapters use different names for the same person or place (e.g. a different first name for the grandmother, or "Willow Cove" vs "Willow Bay"), keep the first one and write the conflict in that entry's facts / description, e.g. "called 'Clara' by mistake in chapter 5".
- facts: key facts and timeline. tone and pointOfView as used in the book.

Return ONLY a JSON object: {"characters":[{"name":"","role":"","age":"","facts":"","relationships":""}],"places":[{"name":"","description":""}],"facts":[""],"tone":"","pointOfView":""}`;
}

/** After a chapter is written: find characters / places that are not in the Story Bible yet. */
export function newEntitiesPrompt(bible: StoryBible, chapter: { number: number; title: string; content: string }) {
  const known = [...bible.characters.map((c) => c.name), ...bible.places.map((p) => p.name)].join(", ") || "(none)";
  return `Below is Chapter ${chapter.number} ("${chapter.title}") of a book. Already known names: ${known}.

List only NEW named characters and NEW named places that appear in this chapter and are not in the known list (also not a short or long form of a known name, e.g. "Maggie" for "Margaret Marsh", and not a known character under another name, e.g. a named owl when "Owl" is known). Skip unnamed people ("the waiter") and real world-famous places unless they are a setting.
Return ONLY JSON: {"characters":[{"name":"","role":"","age":"","facts":"","relationships":""}],"places":[{"name":"","description":""}]} — empty arrays if there is nothing new.

"""
${chapter.content.slice(0, 40000)}
"""`;
}

export const NEW_ENTITIES_SCHEMA = {
  type: "object",
  properties: { characters: STORY_BIBLE_JSON_SCHEMA.properties.characters, places: STORY_BIBLE_JSON_SCHEMA.properties.places },
  required: ["characters", "places"],
};

/** Continuity check of ONE chapter against the Story Bible and its neighbours. */
export function continuityPrompt(opts: {
  bible: string;
  chapter: { number: number; title: string; content: string };
  total: number;
  previousEnding?: string;
}) {
  const isFinal = opts.chapter.number === opts.total;
  return `You are a continuity editor. Check Chapter ${opts.chapter.number} of ${opts.total} ("${opts.chapter.title}") against the Story Bible.

${opts.bible || "(This book has no Story Bible yet — only check the chapter against itself and the previous chapter.)"}
${opts.previousEnding ? `\nThe previous chapter ended with:\n"""${opts.previousEnding}"""\n` : ""}
Find ONLY real problems:
- name: a character called by a different name than in the Story Bible (e.g. a different first name for the same grandmother)
- place: a place with a different name (e.g. "Willow Bay" instead of "Willow Cove")
- contradiction: a fact that contradicts the Story Bible or itself (ages, relationships, objects, timeline)
- repeat: the chapter opens by repeating or paraphrasing the previous chapter's last lines
${isFinal ? "" : "- ending: this is NOT the last chapter, but it ends as if the whole book is over (everything resolved, farewell / epilogue tone)\n"}
For each problem quote the exact words from the chapter. If there are no problems, return an empty list.
Return ONLY JSON: {"issues":[{"type":"name|place|contradiction|repeat|ending","quote":"exact words from the chapter","problem":"one short sentence","fix":"one short suggestion"}]}

"""
${opts.chapter.content.slice(0, 40000)}
"""`;
}

export const CONTINUITY_SCHEMA = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: { type: { type: "string" }, quote: { type: "string" }, problem: { type: "string" }, fix: { type: "string" } },
        required: ["type", "quote", "problem", "fix"],
      },
    },
  },
  required: ["issues"],
};

export function chapterPrompt(opts: {
  book: BookInfo;
  outline: { number: number; title: string; summary: string }[];
  chapter: { number: number; title: string; summary: string };
  /** ~100-word summary of what was actually written in the previous chapter */
  previousRecap?: string;
  /** the last ~300 words of the previous chapter */
  previousEnding?: string;
  /** last lines of earlier chapters — must not be reused */
  earlierEndings: string[];
  targetWords: number;
  instructions?: string;
}) {
  if (isPictureBook(opts.book)) return picturePagePrompt(opts);
  const outline = opts.outline.map((c) => `${c.number}. ${c.title} — ${c.summary}`).join("\n");
  const total = Math.max(...opts.outline.map((c) => c.number), opts.chapter.number);
  const isFinal = opts.chapter.number === total;
  const min = Math.round(opts.targetWords * 0.85);
  const max = Math.round(opts.targetWords * 1.15);

  return `Write Chapter ${opts.chapter.number} of ${total}: "${opts.chapter.title}".

${bookBlock(opts.book)}

Full outline:
${outline}

This chapter should cover: ${opts.chapter.summary}
${opts.previousRecap ? `\nWhat happened in the previous chapter (as written):\n${opts.previousRecap}\n` : ""}${
    opts.previousEnding
      ? `\nThe previous chapter ended with these words (for context only):\n"""${opts.previousEnding}"""\nDo NOT repeat or paraphrase these final lines. Start this chapter with a new scene or a new moment.\n`
      : ""
  }${
    opts.earlierEndings.length
      ? `\nEndings of earlier chapters — do NOT reuse their wording, images or closing ideas:\n${opts.earlierEndings.map((e) => `- "${e}"`).join("\n")}\n`
      : ""
  }${opts.instructions ? `\nExtra instructions from the author: ${opts.instructions}\n` : ""}
Rules:
- Length: about ${opts.targetWords.toLocaleString("en-US")} words (between ${min.toLocaleString("en-US")} and ${max.toLocaleString("en-US")}). Finish the chapter properly — the last sentence must be complete.
- ${
    isFinal
      ? "This is the FINAL chapter: bring the story to its climax and resolve it with a satisfying ending."
      : `This is chapter ${opts.chapter.number} of ${total}, NOT the end of the book. Do not resolve the main story and do not write a closing, "everything is fine now" or reflective farewell ending. End with forward momentum: an open question, a new problem, a decision still to be made or a hook that makes the reader turn the page.`
  }
- Stay inside THIS chapter: write only the events in "This chapter should cover". Do not bring in characters or events that the outline places in later chapters (if a character first appears in chapter ${opts.chapter.number + 1} or later, they must not appear here yet). If you need more words, deepen the scenes of this chapter instead.
- Fresh language: do not reuse phrases, images or sentence patterns from earlier chapters, especially in the last paragraph.
- Do NOT start with the chapter title or "Chapter ${opts.chapter.number}" — start directly with the story text.
- Keep the audience and reading level exactly as described above, the same as in every other chapter.
- Plain text only. Separate paragraphs with a blank line. No markdown, no headings, no notes before or after.
- Stay consistent with the outline, characters, names and tone.`;
}

/** The text of ONE page (spread) of a picture book: 50–150 words, read aloud, one picture. */
function picturePagePrompt(opts: Parameters<typeof chapterPrompt>[0]) {
  const pages = opts.outline.map((c) => `${c.number}. ${c.summary}`).join("\n");
  const total = Math.max(...opts.outline.map((c) => c.number), opts.chapter.number);
  return `Write the text for page ${opts.chapter.number} of ${total} of a PICTURE BOOK.

${bookBlock(opts.book)}

All pages:
${pages}

This page shows: ${opts.chapter.summary}
${opts.previousEnding ? `\nThe previous page ended: """${opts.previousEnding.slice(-400)}"""\n` : ""}${opts.instructions ? `\nExtra instructions from the author: ${opts.instructions}\n` : ""}
Rules:
- Between ${PICTURE_BOOK.minWords} and ${PICTURE_BOOK.maxWords} words — this is ONE page of a picture book, read aloud by a parent.
- Only the moment of this page (it gets one full-page picture). Nothing from other pages.
- Simple, concrete words, short sentences, a gentle rhythm; a little repetition is welcome.
- ${opts.chapter.number === total ? "This is the LAST page: end the story warmly." : "Not the end: finish with a reason to turn the page."}
- Plain text only, no title, no "Page ${opts.chapter.number}", no notes. The last sentence must be complete.`;
}

/** Ask the AI to carry on a chapter that was cut off by the token limit. */
export function continuationPrompt(opts: {
  book: BookInfo;
  chapter: { number: number; title: string; summary: string };
  isFinal: boolean;
  textSoFar: string;
  wordsSoFar: number;
  targetWords: number;
}) {
  const left = opts.targetWords - opts.wordsSoFar;
  return `You are in the middle of writing Chapter ${opts.chapter.number}: "${opts.chapter.title}" of this book.

${bookBlock(opts.book)}

This chapter should cover: ${opts.chapter.summary}

Here is the END of what has been written so far (${opts.wordsSoFar.toLocaleString("en-US")} words in total):
"""${opts.textSoFar.slice(-3000)}"""

Continue the chapter from exactly where this text stops. Do not repeat any of it, do not summarise it, do not restart the chapter.
${
  left > 300
    ? `Write about ${left.toLocaleString("en-US")} more words, then finish the chapter.`
    : "The chapter is almost long enough: wrap it up within a few paragraphs."
}
${opts.isFinal ? "This is the final chapter, so it should end the story." : "End the chapter with forward momentum or a hook — not with the end of the story."}
The last sentence must be complete. Plain text only, paragraphs separated by a blank line. Output only the continuation.`;
}

/** ~100-word summary of a written chapter, used as context for the next chapter. */
export function recapPrompt(chapter: { number: number; title: string; content: string }) {
  return `Summarise Chapter ${chapter.number} ("${chapter.title}") below in about 100 words for the writer of the next chapter: the key events, what changed for the characters, and exactly where and how the chapter ends (open questions, who is where). Plain text, no heading.

"""
${chapter.content.slice(0, 40000)}
"""`;
}

/** Extra context for edits of a book chapter: its Story Bible (names must not change) and the word count. */
export type EditContext = { words: number; bible?: string };
const bibleNote = (ctx: EditContext) => (ctx.bible ? `\n\n${ctx.bible}\nDo not change any of these names or facts.` : "");

export const EDIT_MODES = {
  proofread: {
    label: "Proofread",
    description: "Fix spelling, grammar and punctuation only.",
    system: "You are a meticulous professional proofreader.",
    prompt: (text: string, ctx: EditContext) =>
      `Proofread the text below. Fix ONLY spelling, grammar, punctuation and typos. Do not change the style, wording or meaning. Keep paragraph breaks. Return ONLY the corrected text, nothing else.${bibleNote(ctx)}\n\n"""\n${text}\n"""`,
  },
  line: {
    label: "Line edit",
    description: "Improve flow, clarity and style sentence by sentence — same length.",
    system: "You are a senior line editor at a top publishing house.",
    prompt: (text: string, ctx: EditContext) =>
      `Line-edit the text below: improve clarity, rhythm, word choice and flow sentence by sentence, remove repetition and weak phrasing, while keeping the author's voice, meaning, plot and every scene. Keep paragraph breaks.
LENGTH RULE: the original has ${ctx.words.toLocaleString("en-US")} words. Your edited text must have about the same length — between ${Math.round(ctx.words * 0.9).toLocaleString("en-US")} and ${Math.round(ctx.words * 1.1).toLocaleString("en-US")} words. Do not cut scenes, dialogue or description to shorten it.
Return ONLY the edited text, nothing else.${bibleNote(ctx)}\n\n"""\n${text}\n"""`,
  },
  developmental: {
    label: "Developmental feedback",
    description: "Big-picture notes: structure, pacing, characters, clarity.",
    system: "You are an experienced developmental editor giving kind but honest, specific feedback.",
    prompt: (text: string, ctx: EditContext) =>
      `Give developmental editing feedback on the text below. Use these sections with short headings:\n1. Overall impression\n2. Strengths\n3. Structure & pacing\n4. Characters / voice (or argument & clarity for non-fiction)\n5. Top 5 specific, actionable improvements (quote the passage where helpful)\nUse plain text with simple "- " bullet points.${ctx.bible ? `${bibleNote(ctx)} Point out any place where the text contradicts it.` : ""}\n\n"""\n${text}\n"""`,
  },
} as const;

export type EditMode = keyof typeof EDIT_MODES;

export function marketingPrompt(b: BookInfo, outline: string) {
  const author = b.authorName?.trim();
  return `You are a bestselling book marketer who knows Amazon KDP inside out. Create a complete marketing kit for this book.

${bookBlock(b)}
Author name: ${author || "(not set yet)"}

Chapters:
${outline || "(no outline yet — use the idea)"}

Hard rules for EVERY text:
- Write the title exactly as "${b.title}" — same spelling and capitalization, never change it.
- ${author ? `The author is ${author}. Use this real name; never write placeholders like [Author Name].` : "Never invent an author name; sign emails without a name."}
- Wherever the reader should click to buy or read the book, write exactly {{BOOK_LINK}}. Never invent a URL.
- Everything must fit the audience and age group above (tone, words, categories, hashtags).
- NO SPOILERS: never reveal the ending, the final twist, the final choice or how the main conflict is resolved.
- Plain text only (no markdown, no *asterisks*, no # headings), except amazonDescription which uses simple HTML.

Return ONLY a JSON object in this exact shape:
{
  "blurb": "back-cover blurb, 120-180 words: hook, main character and stakes, the central question — no spoilers. End with a hook question or hook line.",
  "amazonDescription": "Amazon product description, 200-300 words, no spoilers. Simple HTML allowed by KDP only: <b>, <i>, <br>, <ul><li>",
  "keywords": ["exactly 7 KDP keyword phrases, each 2-5 words, what this audience's readers (or their parents) actually type"],
  "categories": ["exactly 3 Amazon Kindle store category paths that match BOTH the genre and the age group (children's books only in Children's eBooks or Teen & Young Adult paths; adult books never in children's paths)"],
  "subtitles": ["3 subtitle ideas that fit the age group and genre — never 'A Novel' for children's or middle-grade books"],
  "socialPosts": [{"platform":"Instagram|Facebook|X|TikTok|LinkedIn","text":"the post"}],
  "adCopy": {"headline":"short ad headline","primaryText":"ad body, 2-4 sentences","callToAction":"button text"},
  "emailSequence": [{"subject":"...","body":"email body, 120-200 words, plain text, includes {{BOOK_LINK}}${author ? `, signed by ${author}` : ""}"}]
}
socialPosts: exactly 5 posts, one per platform, each 2-4 sentences and each including {{BOOK_LINK}}:
- Instagram: a scroll-stopping hook line, a short story tease (no spoilers), then 5-8 relevant hashtags.
- Facebook: warm and personal, invites readers to comment or share.
- X: one punchy post, at most 240 characters including {{BOOK_LINK}}, 1-2 hashtags.
- TikTok: caption for a short video — hook first, then the tease, 3-5 hashtags.
- LinkedIn: professional tone — the idea or theme behind the book and why it matters, no hashtag spam.
emailSequence: exactly 3 emails: 1) announcement / pre-launch, 2) launch day, 3) last-chance / reviews request.`;
}

export type MarketingKitData = {
  blurb: string;
  amazonDescription: string;
  keywords: string[];
  categories?: string[]; // added later — older kits may not have it
  subtitles?: string[]; // added later — subtitle ideas that fit the audience + genre
  socialPosts: { platform: string; text: string }[];
  adCopy: { headline: string; primaryText: string; callToAction: string };
  emailSequence: { subject: string; body: string }[];
};

/* JSON Schemas — make the AI return exactly these shapes. */
const str = { type: "string" };

export const OUTLINE_SCHEMA = {
  type: "object",
  properties: {
    storyBible: STORY_BIBLE_JSON_SCHEMA,
    chapters: {
      type: "array",
      items: { type: "object", properties: { title: str, summary: str }, required: ["title", "summary"] },
    },
  },
  required: ["storyBible", "chapters"],
};

export const MARKETING_SCHEMA = {
  type: "object",
  properties: {
    blurb: str,
    amazonDescription: str,
    keywords: { type: "array", items: str },
    categories: { type: "array", items: str },
    subtitles: { type: "array", items: str },
    socialPosts: { type: "array", items: { type: "object", properties: { platform: str, text: str }, required: ["platform", "text"] } },
    adCopy: { type: "object", properties: { headline: str, primaryText: str, callToAction: str }, required: ["headline", "primaryText", "callToAction"] },
    emailSequence: { type: "array", items: { type: "object", properties: { subject: str, body: str }, required: ["subject", "body"] } },
  },
  required: ["blurb", "amazonDescription", "keywords", "categories", "subtitles", "socialPosts", "adCopy", "emailSequence"],
};
