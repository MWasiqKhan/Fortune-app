import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { createToken, hashPassword, setSessionCookie } from "@/lib/auth";
import { grantSignupBonus } from "@/lib/credits";
import { SIGNUP_BONUS_CREDITS } from "@/lib/config";
import { signupMode } from "@/lib/access";
import { AppError } from "@/lib/errors";

const schema = z.object({
  name: z.string().trim().max(100).optional(),
  email: z.email().transform((e) => e.toLowerCase().trim()),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  inviteCode: z.string().trim().max(64).optional(),
});

export const POST = route(async (req: Request) => {
  const { name, email, password, inviteCode } = schema.parse(await readJson(req));
  const code = inviteCode?.toUpperCase() || "";
  const needsInvite = signupMode() === "invite";
  if (needsInvite && !code) throw new AppError("Sign-up is invite-only right now. Please enter your invite code.", 403, "INVITE_REQUIRED");
  if (await db.user.findUnique({ where: { email } })) {
    throw new AppError("An account with this email already exists. Please log in.", 409, "EMAIL_TAKEN");
  }
  const passwordHash = await hashPassword(password);
  const user = await db.$transaction(async (tx) => {
    if (needsInvite) {
      // Use one seat of the code — atomic, so a code can never go over its max uses.
      const used = await tx.inviteCode.updateMany({
        where: { code, active: true, uses: { lt: db.inviteCode.fields.maxUses } },
        data: { uses: { increment: 1 } },
      });
      if (used.count === 0) throw new AppError("This invite code is not valid or has been used up.", 403, "INVITE_INVALID");
    }
    const u = await tx.user.create({ data: { email, name: name || null, passwordHash, invitedWith: needsInvite ? code : null } });
    await grantSignupBonus(tx, u.id, SIGNUP_BONUS_CREDITS);
    return u;
  });
  const token = await createToken(user.id);
  await setSessionCookie(token);
  return NextResponse.json({ token, user: { id: user.id, email: user.email, name: user.name } }, { status: 201 });
});
