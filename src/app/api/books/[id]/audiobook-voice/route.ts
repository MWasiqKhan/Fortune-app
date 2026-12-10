import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { setAudiobookVoice } from "@/lib/services/audiobook";

const schema = z.object({ voice: z.string().min(1) });

/** Switch the narrator of the whole audiobook (free). The client then re-narrates every chapter. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/audiobook-voice">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { voice } = schema.parse(await readJson(req));
  await setAudiobookVoice(user.id, id, voice);
  return NextResponse.json({ ok: true });
});
