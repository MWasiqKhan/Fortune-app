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

/* --------------------------- The author's own names --------------------------- */

// Capitalised words that are not names (sentence starters, pronouns, labels authors often write).
const NOT_NAMES = new Set(
  "a an the and but or so if when then one once he she it they we i you his her its their our my your this that these those there here who what where why how message ends end begins start note tone theme moral style chapter book story genre gentle cozy funny".split(" "),
);

/**
 * Names the author wrote in the idea ("Pip", "Owl", "Bodkin", "Bramble Wood"): capitalised words
 * used in the middle of a sentence at least once. These are FINAL — the AI must use them exactly.
 */
export function authorNames(idea: string): string[] {
  const found = new Map<string, string>();
  for (const sentence of idea.split(/(?<=[.!?:;])\s+|\n+/)) {
    const words = sentence.split(/\s+/);
    for (let i = 1; i < words.length; i++) {
      const w = words[i].replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "").replace(/['’]s$/u, "");
      if (!/^\p{Lu}\p{Ll}+$/u.test(w) || NOT_NAMES.has(w.toLowerCase())) continue;
      // Join "Bramble Wood"-style two-word names
      const next = words[i + 1]?.replace(/[^\p{L}]+$/gu, "");
      const full = next && /^\p{Lu}\p{Ll}+$/u.test(next) && !NOT_NAMES.has(next.toLowerCase()) && !/[,.;:!?]$/.test(words[i]) ? `${w} ${next}` : w;
      found.set(full.toLowerCase(), full);
      if (full !== w) i++;
    }
  }
  return [...found.values()];
}

/** The author's name this AI name stands for: "Pipwick Thistledown" → "Pip", "Bodkin Grumblepaws" → "Bodkin". */
function authorNameFor(name: string, names: string[]): string | undefined {
  const words = name.split(/\s+/).map((w) => w.toLowerCase());
  return (
    names.find((n) => n.toLowerCase() === name.toLowerCase()) ??
    names.find((n) => !n.includes(" ") && words.includes(n.toLowerCase())) ??
    names.find((n) => !n.includes(" ") && n.length >= 3 && words[0].startsWith(n.toLowerCase()))
  );
}

const joinText = (a: string, b: string, max: number) => [a, b].filter(Boolean).filter((v, i, all) => all.indexOf(v) === i).join("; ").slice(0, max);

/**
 * Make the Story Bible use the author's names exactly, and never keep two characters for one the
 * author named: "Pipwick Thistledown" → "Pip"; "Orla Nightwing — wise owl" next to "Owl" → merged into "Owl".
 * `renamed` lists every change (old → new), e.g. to fix the same names in written chapters.
 */
export function enforceAuthorNames(bible: StoryBible, idea: string): { bible: StoryBible; renamed: { from: string; to: string }[] } {
  const names = authorNames(idea);
  if (names.length === 0) return { bible, renamed: [] };
  const inIdea = (s: string) => new RegExp(`(^|[^\\p{L}])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}]|$)`, "u").test(idea);
  const renamed: { from: string; to: string }[] = [];
  const out: StoryCharacter[] = [];
  const merge = (into: StoryCharacter, c: StoryCharacter) => {
    into.role = joinText(into.role, c.role, 200);
    into.age ||= c.age;
    into.facts = joinText(into.facts, c.facts, 1000);
    into.relationships = joinText(into.relationships, c.relationships, 600);
  };
  // Characters the author named first, so look-alikes merge into them
  const named = (c: StoryCharacter) => inIdea(c.name) || Boolean(authorNameFor(c.name, names));
  const sorted = [...bible.characters].sort((a, b) => Number(!named(a)) - Number(!named(b)));
  for (const c of sorted) {
    // A name written in the idea exactly as it is ("Maya Lopez") is the author's — keep it
    let name = inIdea(c.name) ? c.name : (authorNameFor(c.name, names) ?? c.name);
    // An invented name for a character the author already named by its kind ("Owl"): the role says "owl"
    if (name === c.name && !inIdea(c.name)) {
      const kind = names.find((n) => !n.includes(" ") && new RegExp(`\\b${n.toLowerCase()}\\b`).test(c.role) && !c.role.includes(n));
      if (kind) name = kind;
    }
    if (name !== c.name) renamed.push({ from: c.name, to: name });
    const same = out.find((o) => key(o.name) === key(name));
    if (same) merge(same, c);
    else out.push({ ...c, name });
  }
  return { bible: { ...bible, characters: out }, renamed };
}
