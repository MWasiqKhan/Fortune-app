import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";

const schema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  summary: z.string().max(2000).optional(),
  content: z.string().max(200_000).optional(),
});

/** Save manual edits to a chapter (free). */
export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/chapters/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const data = schema.parse(await readJson(req));
  const chapter = await db.chapter.findFirst({ where: { id, book: { userId: user.id } } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const updated = await db.chapter.update({ where: { id }, data });
  return NextResponse.json({ chapter: updated });
});
