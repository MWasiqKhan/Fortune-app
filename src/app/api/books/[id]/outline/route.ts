import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { DEFAULT_CHAPTER_COUNT } from "@/lib/config";
import { generateOutline } from "@/lib/services/ghostwriting";

export const maxDuration = 120;

const schema = z.object({ chapterCount: z.coerce.number().int().min(3).max(30).default(DEFAULT_CHAPTER_COUNT) });

export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/outline">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { chapterCount } = schema.parse(await readJson(req));
  const chapters = await generateOutline(user.id, id, chapterCount);
  return NextResponse.json({ chapters });
});
