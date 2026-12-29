import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { TRIM_SIZES, type TrimSize } from "@/lib/config";
import { buildOwnCover } from "@/lib/services/cover";

export const maxDuration = 120;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const schema = z.object({
  frontId: z.string().max(40).optional(),
  backId: z.string().max(40).optional(),
  pageCount: z.coerce.number().int().min(1).max(1200),
  trimSize: z.enum(Object.keys(TRIM_SIZES) as [TrimSize, ...TrimSize[]]),
  paper: z.enum(["white", "cream"]),
  barcode: z.boolean().default(true),
  spineText: z.boolean().default(true),
  backCoverText: z.string().max(2500).optional(),
  coverColor: hex.optional(),
  coverTextColor: hex.optional(),
  // One picture with back + spine + front, and where the spine lines are (fractions of its width)
  wrap: z.object({ fileId: z.string().min(1).max(40), left: z.number().min(0).max(1), right: z.number().min(0).max(1) }).optional(),
});

/** "I already have a cover" (free): ebook JPG + KDP and IngramSpark full-wrap PDFs from the author's own images. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/books/[id]/cover/own">) => {
  const user = await requireUser();
  const { id } = await ctx.params;
  const input = schema.parse(await readJson(req));
  if (!input.wrap && !input.frontId) throw new AppError("Upload your front cover first.");
  const result = await buildOwnCover(user.id, id, { ...input, frontId: input.frontId || undefined, backId: input.backId || undefined });
  return NextResponse.json(result);
});
