import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { runContinuityCheck } from "@/lib/services/continuity";

export const maxDuration = 300;

/** AI continuity check of all written chapters against the Story Bible (costs credits). */
export const POST = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]/continuity">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const report = await runContinuityCheck(user.id, id);
  return NextResponse.json({ report });
});
