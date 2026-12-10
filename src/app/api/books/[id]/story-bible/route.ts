import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { buildStoryBibleFromChapters } from "@/lib/services/ghostwriting";

export const maxDuration = 300;

/** "Build Story Bible from my chapters" — for books written before the Story Bible existed (costs credits). */
export const POST = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]/story-bible">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const storyBible = await buildStoryBibleFromChapters(user.id, id);
  return NextResponse.json({ storyBible });
});
