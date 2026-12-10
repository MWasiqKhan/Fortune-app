import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, readJson } from "@/lib/api";
import { checkPassword, createToken, setSessionCookie } from "@/lib/auth";
import { AppError } from "@/lib/errors";

const schema = z.object({
  email: z.string().transform((e) => e.toLowerCase().trim()),
  password: z.string().min(1),
});

/** Web: sets a cookie. Mobile: use the returned `token` as `Authorization: Bearer <token>`. */
export const POST = route(async (req: Request) => {
  const { email, password } = schema.parse(await readJson(req));
  const user = await db.user.findUnique({ where: { email } });
  if (!user?.passwordHash || !(await checkPassword(password, user.passwordHash))) {
    throw new AppError("Wrong email or password.", 401, "BAD_CREDENTIALS");
  }
  const token = await createToken(user.id);
  await setSessionCookie(token);
  return NextResponse.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role } });
});
