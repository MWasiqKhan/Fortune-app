import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { adminAdjust } from "@/lib/credits";

const schema = z.object({
  amount: z.coerce.number().int().refine((n) => n !== 0, "Amount can't be 0").refine((n) => Math.abs(n) <= 1_000_000),
  note: z.string().max(200).default(""),
});

/** Positive amount = add credits, negative = remove credits. */
export const POST = route(async (req: Request, ctx: RouteContext<"/api/admin/users/[id]/credits">) => {
  const admin = await requireAdmin();
  const { id } = await ctx.params;
  const { amount, note } = schema.parse(await readJson(req));
  const tx = await adminAdjust(id, amount, note, admin.email);
  return NextResponse.json({ transaction: tx });
});
