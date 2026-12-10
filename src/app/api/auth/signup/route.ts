import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { createToken, hashPassword, setSessionCookie } from "@/lib/auth";
import { grantSignupBonus } from "@/lib/credits";
import { SIGNUP_BONUS_CREDITS } from "@/lib/config";
import { AppError } from "@/lib/errors";

const schema = z.object({
  name: z.string().trim().max(100).optional(),
  email: z.email().transform((e) => e.toLowerCase().trim()),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
});

export const POST = route(async (req: Request) => {
  const { name, email, password } = schema.parse(await readJson(req));
  if (await db.user.findUnique({ where: { email } })) {
    throw new AppError("An account with this email already exists. Please log in.", 409, "EMAIL_TAKEN");
  }
  const passwordHash = await hashPassword(password);
  const user = await db.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { email, name: name || null, passwordHash } });
    await grantSignupBonus(tx, u.id, SIGNUP_BONUS_CREDITS);
    return u;
  });
  const token = await createToken(user.id);
  await setSessionCookie(token);
  return NextResponse.json({ token, user: { id: user.id, email: user.email, name: user.name } }, { status: 201 });
});
