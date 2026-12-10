import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { saveChapterVersion } from "@/lib/chapter-versions";

const schema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  summary: z.string().max(2000).optional(),
  content: z.string().max(200_000).optional(),
  // Why the text changed (for Version history): "manual" = typed by the author, "edit" = applied from the Editing studio
  reason: z.enum(["manual", "edit"]).optional(),
});

/** Save changes to a chapter (free). The previous text is kept in Version history. */
export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/chapters/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { reason, ...data } = schema.parse(await readJson(req));
  const chapter = await db.chapter.findFirst({ where: { id, book: { userId: user.id } } });
  if (!chapter) throw new AppError("Chapter not found.", 404, "NOT_FOUND");
  const updated = await db.$transaction(async (tx) => {
    if (data.content !== undefined && data.content !== chapter.content) await saveChapterVersion(tx, chapter, reason ?? "manual");
    return tx.chapter.update({ where: { id }, data });
  });
  return NextResponse.json({ chapter: updated });
});
