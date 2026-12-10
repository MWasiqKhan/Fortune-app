import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { saveChapterVersion } from "@/lib/chapter-versions";

/** Restore an older version (free). The current text is saved as a version first, so nothing is lost. */
export const POST = route(async (_req: Request, ctx: RouteContext<"/api/chapters/[id]/versions/[versionId]">) => {
  const user = await requireUser();
  const { id, versionId } = await ctx.params;
  const chapter = await db.chapter.findFirst({ where: { id, book: { userId: user.id } } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const version = await db.chapterVersion.findFirst({ where: { id: versionId, chapterId: id } });
  if (!version) throw new AppError("That version no longer exists.", 404, "NOT_FOUND");
  const updated = await db.$transaction(async (tx) => {
    await saveChapterVersion(tx, chapter, "restore");
    return tx.chapter.update({ where: { id }, data: { content: version.content } });
  });
  return NextResponse.json({ chapter: updated });
});
