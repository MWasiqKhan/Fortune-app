import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { fileUrl } from "@/lib/book-files";
import { generateCoverArt } from "@/lib/services/cover";

export const maxDuration = 180;

const schema = z.object({
  style: z.string().default("illustrated"),
  extra: z.string().max(400).default(""),
  // "full" = AI designs the whole cover incl. title & author; "art" = picture only
  mode: z.enum(["full", "art"]).default("full"),
  title: z.string().max(200).default(""),
  subtitle: z.string().max(200).default(""),
  author: z.string().max(120).default(""),
});

/** AI cover (costs credits). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/art">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { style, extra, mode, title, subtitle, author } = schema.parse(await readJson(req));
  const files = await generateCoverArt(user.id, id, { style, extra, mode, text: { title, subtitle, author } });
  return NextResponse.json({ files: files.map((f) => ({ id: f.id, url: fileUrl(f.id), mode })) });
});
