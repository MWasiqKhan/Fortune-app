import { z } from "zod";

/**
 * The Story Bible: the fixed facts of a book (names, places, key facts, tone, point of view).
 * It is sent with every chapter / edit / marketing prompt so names never drift between chapters.
 * `addedByAI` = found automatically in a written chapter; shown to the author for review.
 */
const text = (max: number) => z.string().trim().max(max).catch("");

export const characterSchema = z.object({
  name: z.string().trim().min(1).max(120),
  role: text(200),
  age: text(60),
  facts: text(1000),
  relationships: text(600),
  addedByAI: z.boolean().optional(),
});
export const placeSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: text(600),
  addedByAI: z.boolean().optional(),
});
export const storyBibleSchema = z.object({
  characters: z.array(characterSchema).max(80).catch([]),
  places: z.array(placeSchema).max(80).catch([]),
  facts: z.array(z.string().trim().min(1).max(400)).max(60).catch([]), // timeline / key facts
  tone: text(400),
  pointOfView: text(200),
});

export type StoryCharacter = z.infer<typeof characterSchema>;
export type StoryPlace = z.infer<typeof placeSchema>;
export type StoryBible = z.infer<typeof storyBibleSchema>;

export const EMPTY_BIBLE: StoryBible = { characters: [], places: [], facts: [], tone: "", pointOfView: "" };

/** Read the saved JSON safely (anything broken is dropped). Null = the book has no Story Bible yet. */
export function readStoryBible(raw: unknown): StoryBible | null {
  if (!raw || typeof raw !== "object") return null;
  const parsed = storyBibleSchema.safeParse(raw);
  if (!parsed.success) return null;
  return {
    ...parsed.data,
    characters: parsed.data.characters.filter((c) => c.name),
    places: parsed.data.places.filter((p) => p.name),
  };
}

export const isEmptyBible = (b: StoryBible | null) => !b || (b.characters.length === 0 && b.places.length === 0 && b.facts.length === 0);

/** The Story Bible as text for a prompt, with the strict "same names" rule. Empty string if there is none. */
export function storyBiblePrompt(b: StoryBible | null) {
  if (isEmptyBible(b)) return "";
  const bible = b!;
  const lines = [
    "STORY BIBLE — use these names and facts exactly. Never invent a new name for an existing character or place, never change a name's spelling, and never contradict these facts.",
  ];
  if (bible.characters.length) {
    lines.push("Characters:");
    for (const c of bible.characters) {
      const bits = [c.role, c.age && `age ${c.age}`, c.facts, c.relationships && `relationships: ${c.relationships}`].filter(Boolean);
      lines.push(`- ${c.name}${bits.length ? ` — ${bits.join("; ")}` : ""}`);
    }
  }
  if (bible.places.length) {
    lines.push("Places:");
    for (const p of bible.places) lines.push(`- ${p.name}${p.description ? ` — ${p.description}` : ""}`);
  }
  if (bible.facts.length) {
    lines.push("Key facts / timeline:");
    for (const f of bible.facts) lines.push(`- ${f}`);
  }
  if (bible.tone) lines.push(`Tone: ${bible.tone}`);
  if (bible.pointOfView) lines.push(`Point of view: ${bible.pointOfView}`);
  return lines.join("\n");
}

const key = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Add newly found characters/places (marked "added by AI"). Existing names are never changed. */
export function mergeNewEntities(bible: StoryBible, found: { characters?: StoryCharacter[]; places?: StoryPlace[] }): { bible: StoryBible; added: number } {
  const have = new Set([...bible.characters.map((c) => key(c.name)), ...bible.places.map((p) => key(p.name))]);
  const characters = [...bible.characters];
  const places = [...bible.places];
  let added = 0;
  for (const c of found.characters ?? []) {
    const k = key(c.name ?? "");
    const parsed = characterSchema.safeParse(c);
    if (!k || have.has(k) || characters.length >= 80 || !parsed.success) continue;
    have.add(k);
    characters.push({ ...parsed.data, addedByAI: true });
    added++;
  }
  for (const p of found.places ?? []) {
    const k = key(p.name ?? "");
    const parsed = placeSchema.safeParse(p);
    if (!k || have.has(k) || places.length >= 80 || !parsed.success) continue;
    have.add(k);
    places.push({ ...parsed.data, addedByAI: true });
    added++;
  }
  return { bible: { ...bible, characters, places }, added };
}

/** JSON Schema the AI must follow when it writes a Story Bible. */
const str = { type: "string" };
export const STORY_BIBLE_JSON_SCHEMA = {
  type: "object",
  properties: {
    characters: {
      type: "array",
      items: {
        type: "object",
        properties: { name: str, role: str, age: str, facts: str, relationships: str },
        required: ["name", "role", "age", "facts", "relationships"],
      },
    },
    places: { type: "array", items: { type: "object", properties: { name: str, description: str }, required: ["name", "description"] } },
    facts: { type: "array", items: str },
    tone: str,
    pointOfView: str,
  },
  required: ["characters", "places", "facts", "tone", "pointOfView"],
};
