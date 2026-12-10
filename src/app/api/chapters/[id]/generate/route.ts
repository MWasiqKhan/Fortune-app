import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { streamChapter } from "@/lib/services/ghostwriting";

export const maxDuration = 300;

const schema = z.object({ instructions: z.string().max(1000).optional() });

/**
 * Streams the chapter as plain text. If it fails half-way, the stream ends with
 * "[[FP_ERROR]]<message>" and the credits are refunded.
 */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/chapters/[id]/generate">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const { instructions } = schema.parse(await readJson(req));
  return streamChapter(user.id, id, instructions?.trim() || undefined);
});
