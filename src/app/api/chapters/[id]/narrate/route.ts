import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { fileUrl } from "@/lib/book-files";
import { narrateChapter } from "@/lib/services/audiobook";

export const maxDuration = 300;

const schema = z.object({ voice: z.string().optional() });

/** Narrate one chapter to MP3 (costs credits). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/chapters/[id]/narrate">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { voice } = schema.parse(await readJson(req));
  const result = await narrateChapter(user.id, id, voice);
  return NextResponse.json({ ...result, url: fileUrl(result.fileId) });
});
