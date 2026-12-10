import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { generateMarketingKit } from "@/lib/services/marketing";

export const maxDuration = 120;

export const POST = route(async (_req: Request, ctx: RouteContext<"/api/books/[id]/marketing">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const kit = await generateMarketingKit(user.id, id);
  return NextResponse.json({ kit });
});
