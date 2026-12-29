import { z } from "zod";
import { BOOK_FONTS, NARRATOR_VOICES, TRIM_SIZES, type BookFont, type NarratorVoiceId, type TrimSize } from "./config";

/** Everything about a book that is not chapters: front/back matter, print format, cover and narration options. */
export type BookSettings = {
  // Front & back matter (the "manuscript" pages around the chapters)
  dedication: string;
  epigraph: string;
  acknowledgements: string;
  aboutAuthor: string;
  copyrightYear: number;
  isbn: string; // optional — Amazon KDP gives a free one for paperbacks
  publisherName: string;
  // Print format
  trimSize: TrimSize;
  font: BookFont;
  fontSize: number; // points
  includeToc: boolean;
  chaptersStartRight: boolean; // print: every chapter starts on a right-hand page
  runningHeaders: boolean; // print: author name on left pages, book title on right pages
  paper: "white" | "cream"; // print paper (changes the spine width)
  // Print cover (back + spine)
  backCoverText: string; // empty = use the blurb from the marketing kit
  coverColor: string; // background of back cover + spine
  coverTextColor: string;
  // "I already have a cover": the author's own finished front / back images (BookFile ids, full resolution)
  ownFrontId: string;
  ownBackId: string;
  ownSpineId: string; // spine cut from the author's one-image full wrap (only when it fits the real spine)
  // Audiobook
  narratorVoice: NarratorVoiceId;
  // The author was offered Title Case for the title and chose to keep their own spelling
  titleCaseDismissed: boolean;
};

export const DEFAULT_SETTINGS: BookSettings = {
  dedication: "",
  epigraph: "",
  acknowledgements: "",
  aboutAuthor: "",
  copyrightYear: new Date().getFullYear(),
  isbn: "",
  publisherName: "",
  trimSize: "5.5x8.5",
  font: "crimson",
  fontSize: 11,
  includeToc: true,
  chaptersStartRight: true,
  runningHeaders: true,
  paper: "white",
  backCoverText: "",
  coverColor: "#14213d",
  coverTextColor: "#ffffff",
  ownFrontId: "",
  ownBackId: "",
  ownSpineId: "",
  narratorVoice: "warm_female",
  titleCaseDismissed: false,
};

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a colour like #14213d");

export const settingsInput = z
  .object({
    dedication: z.string().max(1000),
    epigraph: z.string().max(1000),
    acknowledgements: z.string().max(5000),
    aboutAuthor: z.string().max(3000),
    copyrightYear: z.coerce.number().int().min(1900).max(2200),
    isbn: z.string().trim().max(20),
    publisherName: z.string().trim().max(120),
    trimSize: z.enum(Object.keys(TRIM_SIZES) as [TrimSize, ...TrimSize[]]),
    font: z.enum(Object.keys(BOOK_FONTS) as [BookFont, ...BookFont[]]),
    fontSize: z.coerce.number().min(9).max(14),
    includeToc: z.boolean(),
    chaptersStartRight: z.boolean(),
    runningHeaders: z.boolean(),
    paper: z.enum(["white", "cream"]),
    backCoverText: z.string().max(2500),
    coverColor: hex,
    coverTextColor: hex,
    ownFrontId: z.string().max(40),
    ownBackId: z.string().max(40),
    ownSpineId: z.string().max(40),
    narratorVoice: z.enum(NARRATOR_VOICES.map((v) => v.id) as [NarratorVoiceId, ...NarratorVoiceId[]]),
    titleCaseDismissed: z.boolean(),
  })
  .partial();

/** Read a book's settings, filling anything missing with defaults. */
export function readSettings(raw: unknown): BookSettings {
  const parsed = settingsInput.safeParse(raw ?? {});
  return { ...DEFAULT_SETTINGS, ...(parsed.success ? parsed.data : {}) };
}
