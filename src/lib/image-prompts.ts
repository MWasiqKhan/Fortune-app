/**
 * Image prompts are BUILT from structured fields (scene, style, mood, colours, composition,
 * lighting, audience) — not just the user's sentence — so pictures look like a real book.
 */
import { COVER_STYLES } from "./config";

/** Always added to pictures that must not contain any lettering. */
export const NO_TEXT = "No text, no letters, no words, no numbers, no watermark, no logo, no signature, no border, no frame.";

/** How the picture should feel for each age group. */
export const AUDIENCE_LOOK: Record<string, string> = {
  children: "for young children: soft, friendly and warm, simple rounded shapes, gentle bright colours, cute expressive characters, nothing scary or dark",
  middle_grade: "for readers aged 8–12: adventurous, friendly and full of wonder, clear shapes, age-appropriate, nothing gory or frightening",
  young_adult: "for teen readers: emotional and dramatic, atmospheric, stylish, never graphic or explicit",
  adult: "for adult readers: sophisticated, atmospheric, genre-appropriate",
};

export type ImageStyle = { id: string; label: string; prompt: string };

export const styleById = (id: string | null | undefined): ImageStyle => COVER_STYLES.find((s) => s.id === id) ?? COVER_STYLES[0];

export type CoverPromptInput = {
  mode: "full" | "art";
  scene: string; // subject + scene, one sentence
  styleId: string;
  genre: string;
  audience: string; // audience id (older books: free text)
  mood?: string;
  palette?: string;
  title: string;
  subtitle?: string;
  author: string;
};

const clean = (s: string | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

export function buildCoverPrompt(i: CoverPromptInput) {
  const style = styleById(i.styleId);
  const look = AUDIENCE_LOOK[i.audience] ?? "";
  const mood = clean(i.mood);
  const palette = clean(i.palette);
  const scene = clean(i.scene).replace(/\.$/, "");

  if (i.mode === "full") {
    // Keep the full-cover prompt short: image models print any extra words they are given.
    return [
      `Professional ${i.genre} book cover, portrait 2:3.`,
      `Title "${clean(i.title)}" in large, clean, correctly spelled letters at the top.`,
      i.subtitle ? `Small subtitle "${clean(i.subtitle)}" under the title.` : "",
      `Author name "${clean(i.author)}" in clean letters at the bottom.`,
      "Spell every word exactly as written. No other words, taglines, logos or watermarks.",
      `Picture: ${scene}.`,
      `Style: ${style.prompt}.${mood ? ` Mood: ${mood}.` : ""}${palette ? ` Colours: ${palette}.` : ""}`,
      look ? `Made ${look}.` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  return [
    "Artwork for the front of a book cover, portrait 2:3.",
    `Subject and scene: ${scene}.`,
    `Art style: ${style.prompt}, ${i.genre} genre.`,
    `Mood and lighting: ${mood || "evocative, cinematic soft lighting with one clear light source"}.`,
    palette ? `Colour palette: ${palette}.` : "",
    "Composition: one strong focal point; the main subject in the lower two-thirds; the top third is calm, simple and empty (sky, wall, soft gradient) so a title can be placed there; the bottom edge is calm for the author name.",
    look ? `Audience: ${look}.` : "",
    NO_TEXT,
  ]
    .filter(Boolean)
    .join("\n");
}

/** Make sure an author-edited "picture only" prompt still forbids lettering. */
export function ensureNoText(prompt: string) {
  return /no text/i.test(prompt) ? prompt : `${prompt.trim()}\n${NO_TEXT}`;
}
