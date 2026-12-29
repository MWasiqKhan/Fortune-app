import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { TRIM_SIZES, type TrimSize } from "@/lib/config";
import { detectWrapSpine } from "@/lib/services/cover";

export const maxDuration = 60;

const schema = z.object({
  fileId: z.string().min(1).max(40),
  trimSize: z.enum(Object.keys(TRIM_SIZES) as [TrimSize, ...TrimSize[]]),
  pageCount: z.coerce.number().int().min(1).max(1200),
  paper: z.enum(["white", "cream"]),
});

/** One-picture cover (back + spine + front): find where the spine is, so the author only has to check it. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/wrap">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  return NextResponse.json(await detectWrapSpine(user.id, id, schema.parse(await readJson(req))));
});
