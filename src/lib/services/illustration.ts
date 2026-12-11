import "server-only";
import { db } from "../db";
import { CREDIT_COSTS, illustrationStyle, isPictureBook, TRIM_SIZES } from "../config";
import { generateImage, generateJSON, generateText } from "../ai";
import { toPrintResolution } from "../ai/image";
import { imageFailure } from "./image-errors";
import { runJob } from "../jobs";
import { AppError } from "../errors";
import { addBookFile } from "../book-files";
import { readSettings } from "../book-settings";
import { readStoredFile } from "../storage";
import { AUDIENCE_LOOK, NO_TEXT } from "../image-prompts";
import { readStoryBible } from "../story-bible";
import { audienceText } from "./prompts";
import { getOwnedBook } from "./ghostwriting";

/** Picture sizes we store (then 300 DPI print versions are made from these). */
const SIZE = {
  portrait: { width: 1600, height: 2400 }, // full page (2:3)
  landscape: { width: 2400, height: 1600 }, // under the chapter title (3:2)
  character: { width: 1536, height: 1536 },
};

export async function ownedIllustration(userId: string, id: string) {
  const ill = await db.illustration.findFirst({ where: { id, book: { userId } }, include: { book: true } });
  if (!ill) throw new AppError("Picture not found.", 404, "NOT_FOUND");
  return ill;
}

export async function ownedCharacter(userId: string, id: string) {
  const ch = await db.illustrationCharacter.findFirst({ where: { id, book: { userId } }, include: { book: true } });
  if (!ch) throw new AppError("Character not found.", 404, "NOT_FOUND");
  return ch;
}

/* ------------------------------ Characters ------------------------------ */

/** Add a character to the illustration cast (free). The look is written from the Story Bible. */
export async function addCharacter(userId: string, bookId: string, name: string, description?: string) {
  const book = await getOwnedBook(userId, bookId);
  const clean = name.trim().slice(0, 120);
  if (!clean) throw new AppError("Type the character's name.");
  if (await db.illustrationCharacter.findFirst({ where: { bookId, name: { equals: clean, mode: "insensitive" } } })) {
    throw new AppError(`"${clean}" is already in your cast.`);
  }
  let look = description?.trim() ?? "";
  if (!look) look = await describeLook(book, clean);
  return db.illustrationCharacter.create({ data: { bookId, name: clean, description: look.slice(0, 1000) } });
}

/** A fixed visual description from the Story Bible + idea (free, best-effort). */
async function describeLook(book: Awaited<ReturnType<typeof getOwnedBook>>, name: string) {
  const bible = readStoryBible(book.storyBible);
  const entry = bible?.characters.find((c) => c.name.toLowerCase() === name.toLowerCase());
  try {
    const { text } = await generateText({
      prompt: `Write a fixed VISUAL description of the character "${name}" for an illustrator, so they always draw this character the same way.
Book: ${book.title} (${book.genre}). Readers: ${audienceText(book)}.
Story idea: ${book.idea.slice(0, 1200)}
${entry ? `What we know: ${[entry.role, entry.age && `age ${entry.age}`, entry.facts, entry.relationships].filter(Boolean).join("; ")}` : ""}
In ONE paragraph of at most 60 words cover: species and age, body/face, hair or fur colour and style, eye colour, typical clothes with their colours, one memorable detail. Only things you can see. Reply with the paragraph only.`,
      temperature: 0.4,
      maxTokens: 1500,
    });
    return text.replace(/\s+/g, " ").trim();
  } catch {
    return entry ? [entry.role, entry.age && `age ${entry.age}`, entry.facts].filter(Boolean).join(", ") : "";
  }
}

/** Reference image of a character: front view, neutral pose, plain background (costs credits). */
export async function generateCharacterRef(userId: string, characterId: string) {
  const ch = await ownedCharacter(userId, characterId);
  const style = illustrationStyle(ch.book.illustrationStyle);
  if (!ch.description.trim()) throw new AppError("Describe how the character looks first.");
  const prompt = [
    `Character reference sheet for a book illustrator: ${ch.name}.`,
    `Look: ${ch.description}.`,
    "Full body, front view, standing in a neutral relaxed pose, arms at the sides, looking at the viewer.",
    "Plain light grey background, even soft studio lighting, the whole character visible with space around it. One character only.",
    `Art style: ${style.prompt}.`,
    AUDIENCE_LOOK[ch.book.audience] ? `Made ${AUDIENCE_LOOK[ch.book.audience]}.` : "",
    NO_TEXT,
  ]
    .filter(Boolean)
    .join("\n");

  return runJob(
    {
      userId,
      bookId: ch.bookId,
      type: "illustration.character",
      cost: CREDIT_COSTS["illustration.character"],
      description: `Character reference: ${ch.name}`.slice(0, 200),
      input: { characterId, style: style.id },
    },
    async () => {
      let img;
      try {
        img = await generateImage({ prompt, orientation: "square", quality: "final", target: SIZE.character });
      } catch (e) {
        throw imageFailure(e);
      }
      const file = await addBookFile({
        userId,
        bookId: ch.bookId,
        kind: "character_ref",
        data: img.data,
        mime: img.mime,
        meta: { characterId, source: "ai", provider: img.provider, style: style.id, prompt },
      });
      await db.illustrationCharacter.update({ where: { id: characterId }, data: { refFileId: file.id } });
      return { result: file, provider: img.provider, preview: `reference for ${ch.name}` };
    },
  );
}

/** The author's own reference picture for a character (free). */
export async function uploadCharacterRef(userId: string, characterId: string, file: File) {
  const ch = await ownedCharacter(userId, characterId);
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new AppError("Please upload a PNG, JPG or WEBP image.");
  if (file.size > 4 * 1024 * 1024) throw new AppError("Image is too big (max 4 MB).");
  const saved = await addBookFile({
    userId,
    bookId: ch.bookId,
    kind: "character_ref",
    data: new Uint8Array(await file.arrayBuffer()),
    mime: file.type,
    meta: { characterId, source: "upload", filename: file.name },
  });
  await db.illustrationCharacter.update({ where: { id: characterId }, data: { refFileId: saved.id } });
  return saved;
}

/* -------------------------------- Scenes -------------------------------- */

type ChapterScene = { title: string; description: string; characters: string[] };

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Is this name (or creature word) in the text, as a whole word? Plurals count ("fireflies" ↔ "firefly"). */
const mentions = (text: string, word: string) => {
  const w = escapeRe(word.toLowerCase()).replace(/y$/, "(?:y|ies)");
  return new RegExp(`(^|[^\\p{L}])${w}(?:s|es)?([^\\p{L}]|$)`, "u").test(text.toLowerCase());
};
/** A character appears in a chapter when their name — or its first word ("Maya" for "Maya Lopez") — is in it. */
const inChapter = (text: string, name: string) => mentions(text, name) || (name.includes(" ") && !/^the\s/i.test(name) && mentions(text, name.split(" ")[0]));

// People and creatures a picture could wrongly add. One that the chapter never mentions = invented.
const BEINGS =
  "mouse mice rabbit bunny hare fox badger owl hedgehog squirrel deer stag wolf bear cat kitten dog puppy bird robin crow raven duck goose swan frog toad snail beetle bee butterfly moth spider ant worm firefly fish horse pony cow pig sheep goat chicken hen mole otter bat lion tiger elephant monkey dragon unicorn fairy elf goblin troll giant witch wizard ghost robot king queen prince princess knight boy girl man woman baby child children grandmother grandfather granny grandpa mother father";
const BEING_WORDS = BEINGS.split(" ");

/**
 * The problems of a suggested scene for ONE chapter: characters from other chapters, or people /
 * creatures the chapter never mentions (e.g. a "moss-covered mouse" that is not in the story).
 */
function sceneProblems(scene: ChapterScene, chapterText: string, known: string[]): string[] {
  const problems: string[] = [];
  for (const name of known) {
    if (!inChapter(chapterText, name) && inChapter(`${scene.description} ${scene.characters.join(" ")}`, name)) problems.push(`"${name}" is not in this chapter`);
  }
  for (const being of BEING_WORDS) {
    if (mentions(scene.description, being) && !mentions(chapterText, being)) problems.push(`there is no ${being} in this chapter`);
  }
  return problems;
}

/** Ask for ONE scene from ONE chapter, using only its text and the characters in it. Retries once if it adds anyone else. */
async function sceneForChapter<C extends { id: string; number: number; title: string; content: string }>(
  book: Awaited<ReturnType<typeof getOwnedBook>>,
  ch: C,
  known: string[],
): Promise<{ ch: C; scene: ChapterScene; provider: string }> {
  const text = ch.content.slice(0, 14000);
  const present = known.filter((n) => inChapter(text, n));
  const absent = known.filter((n) => !present.includes(n));
  let problems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, provider } = await generateJSON<{ title?: string; description?: string; characters?: string[] }>({
      prompt: `You are an art director for an illustrated book. Choose ONE moment from ${isPictureBook(book) ? "page" : "Chapter"} ${ch.number} ("${ch.title}") below that makes a strong picture.
Book: ${book.title} (${book.genre}). Readers: ${audienceText(book)}.
Characters in THIS chapter: ${present.join(", ") || "(only the ones named in the text)"}
${absent.length ? `NOT in this chapter (never show them): ${absent.join(", ")}\n` : ""}
Rules: show ONLY characters, creatures, objects and events that are in THIS chapter's text. Do not add any person or animal the text does not mention, and nothing from other chapters.
${problems.length ? `Your last answer was wrong: ${problems.join("; ")}. Pick a moment with only what is in this chapter.\n` : ""}
--- Chapter ${ch.number}: ${ch.title} ---
${text}
---

Return: a short title, a visual description (max 60 words: who is where doing what, setting, time of day, mood — only what can be seen, no text or signs), and the names of the characters who appear (only from the list above).
Return ONLY JSON: {"title":"","description":"","characters":[""]}`,
      temperature: attempt === 0 ? 0.6 : 0.3,
      maxTokens: 1500,
    });
    const scene: ChapterScene = {
      title: String(data.title ?? "").trim(),
      description: String(data.description ?? "").trim(),
      // "In this picture" may only list characters who are really in the chapter
      characters: (data.characters ?? []).map((n) => String(n).trim()).filter((n) => n && present.some((p) => p.toLowerCase() === n.toLowerCase())),
    };
    if (!scene.description) continue;
    problems = sceneProblems(scene, text, known);
    if (problems.length === 0) return { ch, scene, provider };
    console.warn(`[illustration] chapter ${ch.number} scene rejected: ${problems.join("; ")}`);
  }
  throw new AppError(`No valid scene for chapter ${ch.number}`, 502);
}

/** Suggest one scene per written chapter (that has no picture yet) from the chapter text. */
export async function suggestScenes(userId: string, bookId: string) {
  const book = await getOwnedBook(userId, bookId);
  const [chapters, existing, cast] = await Promise.all([
    db.chapter.findMany({ where: { bookId, NOT: { content: "" } }, orderBy: { number: "asc" }, select: { id: true, number: true, title: true, content: true, recap: true } }),
    db.illustration.findMany({ where: { bookId }, select: { chapterId: true, order: true } }),
    db.illustrationCharacter.findMany({ where: { bookId }, select: { id: true, name: true } }),
  ]);
  const taken = new Set(existing.map((e) => e.chapterId));
  const todo = chapters.filter((c) => !taken.has(c.id));
  if (todo.length === 0) throw new AppError(chapters.length ? "Every written chapter already has a scene." : "Write at least one chapter first.");

  return runJob(
    {
      userId,
      bookId,
      type: "illustration.scenes",
      cost: CREDIT_COSTS["illustration.scenes"],
      description: `Scene ideas: ${book.title}`.slice(0, 200),
      input: { chapters: todo.length },
    },
    async () => {
      // Every name the book knows: Story Bible characters + the illustration cast
      const bible = readStoryBible(book.storyBible);
      const known = [...new Set([...(bible?.characters.map((c) => c.name) ?? []), ...cast.map((c) => c.name)])];
      // One request per chapter (a few at a time), each with ONLY that chapter's text and characters
      const results: ({ ch: (typeof todo)[number]; scene: ChapterScene; provider: string } | null)[] = [];
      for (let i = 0; i < todo.length; i += 4) {
        results.push(...(await Promise.all(todo.slice(i, i + 4).map((ch) => sceneForChapter(book, ch, known).catch(() => null)))));
      }
      let order = Math.max(0, ...existing.map((e) => e.order)) + 1;
      const created = [];
      let provider = "";
      for (const r of results) {
        if (!r) continue;
        const { ch, scene: sc } = r;
        provider = r.provider;
        const names = sc.characters.map((n) => n.toLowerCase());
        created.push(
          await db.illustration.create({
            data: {
              bookId,
              chapterId: ch.id,
              order: order++,
              title: String(sc.title ?? "").slice(0, 200) || ch.title,
              description: String(sc.description).slice(0, 1500),
              characterIds: cast.filter((c) => names.some((n) => n.includes(c.name.toLowerCase().split(" ")[0]))).map((c) => c.id),
              // Picture books: one full-page picture per spread
              ...(isPictureBook(book) ? { placement: "full_page_before" } : {}),
            },
          }),
        );
      }
      if (created.length === 0) throw new AppError("The AI gave no usable scenes. Your credits were refunded — please try again.", 502);
      return { result: created.length, provider, preview: `${created.length} scenes` };
    },
  );
}

/** A scene added by the author (free). */
export async function addScene(userId: string, bookId: string, chapterId: string | null) {
  await getOwnedBook(userId, bookId);
  if (chapterId && !(await db.chapter.findFirst({ where: { id: chapterId, bookId } }))) throw new AppError("Chapter not found.", 404);
  const last = await db.illustration.aggregate({ where: { bookId }, _max: { order: true } });
  return db.illustration.create({ data: { bookId, chapterId, order: (last._max.order ?? 0) + 1, title: "New picture" } });
}

/** Build the picture prompt from the scene, the cast's fixed looks and the book style. */
function scenePrompt(opts: {
  description: string;
  style: string;
  audience: string;
  cast: { name: string; description: string; hasRef: boolean }[];
  orientation: "portrait" | "landscape";
}) {
  return [
    `Book illustration, ${opts.orientation === "portrait" ? "full page, portrait 2:3" : "wide 3:2 picture for the top of a chapter"}.`,
    `Scene: ${opts.description.trim()}`,
    opts.cast.length
      ? `Characters — draw each EXACTLY as described${opts.cast.some((c) => c.hasRef) ? " and exactly as in the reference images (same face, hair, colours and clothes)" : ""}:\n${opts.cast
          .map((c) => `- ${c.name}: ${c.description}`)
          .join("\n")}`
      : "",
    `Art style (the same in every picture of this book): ${opts.style}.`,
    AUDIENCE_LOOK[opts.audience] ? `Made ${AUDIENCE_LOOK[opts.audience]}.` : "",
    "Clear composition with one focal point, readable at small size.",
    NO_TEXT,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Generate (or redo) a scene picture. Every result is kept as a version. Costs credits. */
export async function generateIllustration(userId: string, illustrationId: string, quality: "draft" | "final") {
  const ill = await ownedIllustration(userId, illustrationId);
  if (!ill.description.trim()) throw new AppError("Describe what the picture should show first.");
  const style = illustrationStyle(ill.book.illustrationStyle);
  const cast = await db.illustrationCharacter.findMany({ where: { bookId: ill.bookId, id: { in: ill.characterIds } } });
  const orientation = ill.placement === "after_title" ? "landscape" : "portrait";
  const prompt = scenePrompt({
    description: ill.description,
    style: style.prompt,
    audience: ill.book.audience,
    cast: cast.map((c) => ({ name: c.name, description: c.description, hasRef: Boolean(c.refFileId) })),
    orientation,
  });
  const type = quality === "draft" ? "illustration.draft" : "illustration.final";

  return runJob(
    {
      userId,
      bookId: ill.bookId,
      type,
      cost: CREDIT_COSTS[type],
      description: `Illustration${quality === "draft" ? " (draft)" : ""}: ${ill.title || "picture"}`.slice(0, 200),
      input: { illustrationId, quality, style: style.id, characters: cast.map((c) => c.name) },
    },
    async () => {
      // The characters' reference images go in as INPUT images, so they look the same in every picture.
      const refs = [];
      for (const c of cast) {
        if (!c.refFileId) continue;
        const f = await db.bookFile.findUnique({ where: { id: c.refFileId } });
        if (f) refs.push({ data: await readStoredFile(f.storageKey), mime: f.mime });
      }
      let img;
      try {
        img = await generateImage({ prompt, orientation, quality, references: refs, target: SIZE[orientation] });
      } catch (e) {
        throw imageFailure(e);
      }
      const file = await addBookFile({
        userId,
        bookId: ill.bookId,
        chapterId: ill.chapterId ?? undefined,
        kind: "illustration",
        data: img.data,
        mime: img.mime,
        meta: { illustrationId, quality, style: style.id, provider: img.provider, width: img.width, height: img.height, references: refs.length, prompt },
      });
      await db.illustration.update({ where: { id: illustrationId }, data: { currentFileId: file.id } });
      return { result: file, provider: img.provider, preview: `${quality} picture` };
    },
  );
}

/** Make an older version the one used in the book (free). */
export async function useVersion(userId: string, illustrationId: string, fileId: string) {
  const ill = await ownedIllustration(userId, illustrationId);
  const file = await db.bookFile.findFirst({ where: { id: fileId, bookId: ill.bookId, kind: "illustration" } });
  if (!file || (file.meta as { illustrationId?: string } | null)?.illustrationId !== illustrationId) throw new AppError("Version not found.", 404);
  return db.illustration.update({ where: { id: illustrationId }, data: { currentFileId: fileId } });
}

/** 300 DPI PNG of the current picture, sized for a full page of the book's print size (free). */
export async function printVersion(userId: string, illustrationId: string) {
  const ill = await ownedIllustration(userId, illustrationId);
  if (!ill.currentFileId) throw new AppError("Generate the picture first.");
  const file = await db.bookFile.findUniqueOrThrow({ where: { id: ill.currentFileId } });
  const trim = TRIM_SIZES[readSettings(ill.book.settings).trimSize];
  // Inside the page margins (about 0.75" on each side)
  const widthIn = trim.width - 1.5;
  const heightIn = ill.placement === "after_title" ? widthIn / 1.5 : widthIn * 1.5;
  const png = await toPrintResolution(await readStoredFile(file.storageKey), widthIn, heightIn, "png");
  return addBookFile({
    userId,
    bookId: ill.bookId,
    kind: "illustration_print",
    data: png,
    mime: "image/png",
    meta: { illustrationId, sourceFileId: file.id, dpi: 300, widthIn, heightIn, filename: `${(ill.title || "illustration").replace(/[^\w\- ]+/g, "").trim().slice(0, 50) || "illustration"}-300dpi.png` },
  });
}
