import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fileUrl } from "@/lib/book-files";
import { ILLUSTRATION_PLACEMENTS, type IllustrationPlacement } from "@/lib/config";
import { generateIllustration, ownedIllustration, useVersion } from "@/lib/services/illustration";

export const maxDuration = 300;

const patchSchema = z.object({
  title: z.string().trim().max(200).optional(),
  description: z.string().max(1500).optional(),
  chapterId: z.string().nullable().optional(),
  characterIds: z.array(z.string()).max(8).optional(),
  placement: z.enum(Object.keys(ILLUSTRATION_PLACEMENTS) as [IllustrationPlacement, ...IllustrationPlacement[]]).optional(),
  currentFileId: z.string().optional(), // pick an older version
});

/** Edit a scene (free). */
export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/illustrations/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const ill = await ownedIllustration(user.id, id);
  const { currentFileId, ...data } = patchSchema.parse(await readJson(req));
  if (data.chapterId && !(await db.chapter.findFirst({ where: { id: data.chapterId, bookId: ill.bookId } }))) throw new AppError("Chapter not found.", 404);
  if (data.characterIds) {
    const ok = await db.illustrationCharacter.count({ where: { id: { in: data.characterIds }, bookId: ill.bookId } });
    if (ok !== data.characterIds.length) throw new AppError("Unknown character.");
  }
  if (currentFileId) await useVersion(user.id, id, currentFileId);
  const illustration = await db.illustration.update({ where: { id }, data });
  return NextResponse.json({ illustration });
});

/** Delete a scene and all its versions (free). */
export const DELETE = route(async (_req: Request, ctx: RouteContext<"/api/illustrations/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const ill = await ownedIllustration(user.id, id);
  await db.illustration.delete({ where: { id } });
  await db.bookFile.deleteMany({ where: { bookId: ill.bookId, kind: { in: ["illustration", "illustration_print"] }, meta: { path: ["illustrationId"], equals: id } } });
  return NextResponse.json({ ok: true });
});

const genSchema = z.object({ quality: z.enum(["draft", "final"]).default("final") });

/** Generate or redo the picture (costs credits; every result is kept as a version). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/illustrations/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { quality } = genSchema.parse(await readJson(req));
  const file = await generateIllustration(user.id, id, quality);
  return NextResponse.json({ file: { id: file.id, url: fileUrl(file.id) } });
});
