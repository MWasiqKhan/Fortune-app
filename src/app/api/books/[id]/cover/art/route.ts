import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { fileUrl } from "@/lib/book-files";
import { generateCoverArt } from "@/lib/services/cover";
import { coverSchema } from "@/lib/cover-input";

// High-quality images can take a minute each (and a slow one is retried once)
export const maxDuration = 300;


/** AI cover (costs credits). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/art">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { style, extra, mode, title, subtitle, author, mood, palette, prompt } = coverSchema.parse(await readJson(req));
  const files = await generateCoverArt(user.id, id, { style, extra, mode, mood, palette, prompt, text: { title, subtitle, author } });
  return NextResponse.json({ files: files.map((f) => ({ id: f.id, url: fileUrl(f.id), mode })) });
});
