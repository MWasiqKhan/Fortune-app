import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";

const schema = z.object({ active: z.boolean().optional(), maxUses: z.coerce.number().int().min(1).max(10000).optional() });

/** Switch an invite code on/off or change its max uses (admin). */
export const PATCH = route(async (req: Request, ctx: RouteContext<"/api/admin/invites/[id]">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const invite = await db.inviteCode.update({ where: { id }, data: schema.parse(await readJson(req)) });
  return NextResponse.json({ invite });
});
