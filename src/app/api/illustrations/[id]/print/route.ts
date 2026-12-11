import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { fileUrl } from "@/lib/book-files";
import { printVersion } from "@/lib/services/illustration";

export const maxDuration = 60;

/** Make the 300 DPI PNG of the current picture (free) and return its download link. */
export const POST = route(async (_req: Request, ctx: RouteContext<"/api/illustrations/[id]/print">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const file = await printVersion(user.id, id);
  return NextResponse.json({ url: fileUrl(file.id, true) });
});
