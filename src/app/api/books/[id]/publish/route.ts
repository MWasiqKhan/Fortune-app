import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { buildPublishingFiles } from "@/lib/services/publishing";

export const maxDuration = 120;

/** Build EPUB + print interior PDF + print cover PDF (costs credits). */
export const POST = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]/publish">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const result = await buildPublishingFiles(user.id, id);
  return NextResponse.json(result);
});
