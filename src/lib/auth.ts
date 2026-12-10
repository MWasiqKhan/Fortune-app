import "server-only";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { AppError } from "./errors";

/**
 * Auth = a signed JWT.
 * - Website: stored in an httpOnly cookie.
 * - Mobile app: send it as `Authorization: Bearer <token>` (get it from POST /api/auth/login).
 */
export const SESSION_COOKIE = "fp_session";
const SESSION_DAYS = 30;

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET is missing or shorter than 32 characters (see .env.example)");
  return new TextEncoder().encode(s);
}

export async function createToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret());
}

async function verifyToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const hashPassword = (pw: string) => bcrypt.hash(pw, 10);
export const checkPassword = (pw: string, hash: string) => bcrypt.compare(pw, hash);

const publicUserSelect = {
  id: true,
  email: true,
  name: true,
  role: true,
  credits: true,
  planCredits: true,
  topupCredits: true,
  plan: true,
  planRenewsAt: true,
  createdAt: true,
} as const;

/** The logged-in user (Bearer token first, then cookie), or null. */
export async function getCurrentUser() {
  const auth = (await headers()).get("authorization");
  const token = auth?.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const userId = await verifyToken(token);
  if (!userId) return null;
  return db.user.findUnique({ where: { id: userId }, select: publicUserSelect });
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** For API routes: throws 401 if not logged in. */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) throw new AppError("Please log in first.", 401, "UNAUTHORIZED");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new AppError("Admins only.", 403, "FORBIDDEN");
  return user;
}

/** For pages: redirects to /login if not logged in. */
export async function pageUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function pageAdmin() {
  const user = await pageUser();
  if (user.role !== "ADMIN") redirect("/dashboard");
  return user;
}
