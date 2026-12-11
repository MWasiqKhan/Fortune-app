import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { addCharacter, addScene, suggestScenes } from "@/lib/services/illustration";

export const maxDuration = 120;

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("addCharacter"), name: z.string().trim().min(1).max(120), description: z.string().max(1000).optional() }),
  z.object({ action: z.literal("addScene"), chapterId: z.string().nullable().optional() }),
  z.object({ action: z.literal("suggestScenes") }), // costs credits
]);

/** Illustrations of a book: add a character, add a scene, or let the AI suggest one scene per chapter. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/illustrations">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const input = schema.parse(await readJson(req));
  if (input.action === "addCharacter") return NextResponse.json({ character: await addCharacter(user.id, id, input.name, input.description) });
  if (input.action === "addScene") return NextResponse.json({ illustration: await addScene(user.id, id, input.chapterId ?? null) });
  return NextResponse.json({ created: await suggestScenes(user.id, id) });
});
