import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { AppError } from "@/lib/errors";

const schema = z.object({
  code: z
    .string()
    .trim()
    .max(32)
    .regex(/^[A-Za-z0-9_-]*$/, "Use only letters, numbers, - and _")
    .optional(),
  maxUses: z.coerce.number().int().min(1).max(10000),
  note: z.string().trim().max(200).optional(),
});

/** Create an invite code (admin). Leave `code` empty for a random one. */
export const POST = route(async (req: Request) => {
  const admin = await requireAdmin();
  const { code, maxUses, note } = schema.parse(await readJson(req));
  const finalCode = (code || randomBytes(4).toString("hex")).toUpperCase();
  if (await db.inviteCode.findUnique({ where: { code: finalCode } })) throw new AppError("That code already exists.", 409);
  const invite = await db.inviteCode.create({ data: { code: finalCode, maxUses, note: note ?? "", createdBy: admin.email } });
  return NextResponse.json({ invite }, { status: 201 });
});
