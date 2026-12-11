import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { fileUrl } from "@/lib/book-files";
import { generateCharacterRef, ownedCharacter, uploadCharacterRef } from "@/lib/services/illustration";

export const maxDuration = 300;

const patchSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), description: z.string().max(1000).optional() });

/** Edit a character's name or fixed look (free). */
export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/illustrations/characters/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  await ownedCharacter(user.id, id);
  const character = await db.illustrationCharacter.update({ where: { id }, data: patchSchema.parse(await readJson(req)) });
  return NextResponse.json({ character });
});

/** Remove a character from the cast (free). Scenes simply stop using it. */
export const DELETE = route(async (_req: Request, ctx: RouteContext<"/api/illustrations/characters/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const ch = await ownedCharacter(user.id, id);
  await db.illustrationCharacter.delete({ where: { id } });
  const scenes = await db.illustration.findMany({ where: { bookId: ch.bookId, characterIds: { has: id } }, select: { id: true, characterIds: true } });
  for (const s of scenes) await db.illustration.update({ where: { id: s.id }, data: { characterIds: s.characterIds.filter((c) => c !== id) } });
  return NextResponse.json({ ok: true });
});

/**
 * Reference image. JSON body: generate it with AI (costs credits).
 * Multipart form with "file": use the author's own picture (free).
 */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/illustrations/characters/[id]">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) throw new AppError("Choose an image to upload.");
    const saved = await uploadCharacterRef(user.id, id, file);
    return NextResponse.json({ file: { id: saved.id, url: fileUrl(saved.id) } });
  }
  const saved = await generateCharacterRef(user.id, id);
  return NextResponse.json({ file: { id: saved.id, url: fileUrl(saved.id) } });
});
