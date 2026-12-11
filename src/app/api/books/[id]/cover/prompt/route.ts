import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { previewCoverPrompt } from "@/lib/services/cover";
import { coverSchema } from "@/lib/cover-input";

export const maxDuration = 60;

/** "Advanced": build the cover prompt so the author can read and edit it before generating (free). */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/prompt">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { style, extra, mode, title, subtitle, author, mood, palette } = coverSchema.parse(await readJson(req));
  const prompt = await previewCoverPrompt(user.id, id, { style, extra, mode, mood, palette, text: { title, subtitle, author } });
  return NextResponse.json({ prompt });
});
