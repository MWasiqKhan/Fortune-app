import { z } from "zod";

/** Body of the AI cover requests (generate + "Advanced" prompt preview). */
export const coverSchema = z.object({
  style: z.string().default("illustrated"),
  extra: z.string().max(400).default(""),
  // "full" = AI designs the whole cover incl. title & author; "art" = picture only
  mode: z.enum(["full", "art"]).default("full"),
  title: z.string().max(200).default(""),
  subtitle: z.string().max(200).default(""),
  author: z.string().max(120).default(""),
  mood: z.string().max(200).default(""),
  palette: z.string().max(200).default(""),
  // "Advanced": the author's edited prompt (empty = build it automatically)
  prompt: z.string().max(4000).default(""),
});
