import "server-only";
import type { Prisma } from "@prisma/client";
import { AppError } from "./errors";

type Tx = Prisma.TransactionClient;

/**
 * Who may do what on the public site (see .env.example):
 *  - SIGNUP_MODE="invite"  → signing up needs an invite code (admins create them in Admin → Invites)
 *  - SIMULATED_PAYMENTS="true" + admin / TEST_USER_EMAILS → only these people can "buy" without paying
 *  - AI_DAILY_JOBS_PER_USER / AI_DAILY_CREDITS_GLOBAL → daily safety limits on AI usage
 */

export const signupMode = (): "open" | "invite" => (process.env.SIGNUP_MODE?.trim().toLowerCase() === "invite" ? "invite" : "open");

const testUserEmails = () =>
  (process.env.TEST_USER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

/** Simulated ("fake") purchases: only when switched on AND for admins / allowlisted testers. */
export function canUseSimulatedPayments(user: { email: string; role: string } | null | undefined) {
  if (!user || process.env.SIMULATED_PAYMENTS?.trim().toLowerCase() !== "true") return false;
  return user.role === "ADMIN" || testUserEmails().includes(user.email.toLowerCase());
}

const intEnv = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
};

export const dailyLimits = () => ({
  perUserJobs: intEnv("AI_DAILY_JOBS_PER_USER", 60),
  globalCredits: intEnv("AI_DAILY_CREDITS_GLOBAL", 20000),
});

/** Image jobs (covers, illustrations) — limited per user and in total per day. */
export const isImageJob = (type: string) => type === "design.cover" || type.startsWith("illustration.");
export const imageCaps = () => ({
  perUser: intEnv("IMAGE_DAILY_CAP_PER_USER", 20),
  global: intEnv("IMAGE_DAILY_CAP_GLOBAL", 300),
});

/** Jobs that call a paid/limited AI service. Building files (publishing.*) is local work and never limited. */
export const isAIJob = (type: string) => !type.startsWith("publishing.");

/** Midnight UTC today — daily limits reset then. */
const startOfDayUTC = () => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
};

/**
 * Throws a friendly 429 if this AI job would go over today's limits. Admins are not limited.
 * Call inside the startJob transaction AFTER locking the user row, so parallel requests
 * from the same user are counted one after another.
 */
export async function checkDailyLimits(tx: Tx, userId: string, type: string, cost: number) {
  if (!isAIJob(type)) return;
  const user = await tx.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role === "ADMIN") return;
  const since = startOfDayUTC();
  const limits = dailyLimits();

  const mine = await tx.job.count({ where: { userId, createdAt: { gte: since }, NOT: { type: { startsWith: "publishing." } } } });
  if (mine >= limits.perUserJobs) {
    throw new AppError(
      `You've reached today's limit of ${limits.perUserJobs} AI actions. It resets at midnight (UTC) — please come back tomorrow. No credits were taken.`,
      429,
      "DAILY_LIMIT",
    );
  }

  // Paid image generation has its own caps (images cost real money per picture)
  if (isImageJob(type)) {
    const caps = imageCaps();
    const imagesToday = { createdAt: { gte: since }, OR: [{ type: "design.cover" }, { type: { startsWith: "illustration." } }] };
    if ((await tx.job.count({ where: { ...imagesToday, userId } })) >= caps.perUser) {
      throw new AppError(
        `You've reached today's limit of ${caps.perUser} image designs. It resets at midnight (UTC). No credits were taken.`,
        429,
        "DAILY_LIMIT",
      );
    }
    if ((await tx.job.count({ where: { ...imagesToday, refunded: false } })) >= caps.global) {
      console.warn(`[limits] global daily image cap reached (${caps.global})`);
      throw new AppError("Our image studio has reached its capacity for today. Please try again tomorrow — no credits were taken.", 429, "DAILY_LIMIT");
    }
  }

  const all = await tx.job.aggregate({
    _sum: { cost: true },
    where: { createdAt: { gte: since }, refunded: false, NOT: { type: { startsWith: "publishing." } } },
  });
  if ((all._sum.cost ?? 0) + cost > limits.globalCredits) {
    console.warn(`[limits] global daily AI cap reached (${limits.globalCredits} credits)`);
    throw new AppError(
      "Our AI studio has reached its capacity for today. Please try again tomorrow — no credits were taken.",
      429,
      "DAILY_LIMIT",
    );
  }
}
