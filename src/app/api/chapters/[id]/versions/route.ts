import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";

/** Older versions of a chapter, newest first (max 10). */
export const GET = route(async (_req: Request, ctx: RouteContext<"/api/chapters/[id]/versions">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const chapter = await db.chapter.findFirst({ where: { id, book: { userId: user.id } }, select: { id: true } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const versions = await db.chapterVersion.findMany({
    where: { chapterId: id },
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, content: true, reason: true, createdAt: true },
  });
  return NextResponse.json({ versions });
});
