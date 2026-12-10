import "server-only";
import { Prisma, type CreditTxType } from "@prisma/client";
import { db } from "./db";
import { AppError, InsufficientCreditsError } from "./errors";

type Tx = Prisma.TransactionClient;

type Movement = {
  userId: string;
  type: CreditTxType;
  planDelta: number; // + adds to plan bucket, - removes
  topupDelta: number; // + adds to top-up bucket, - removes
  description: string;
  jobId?: string;
  stripeRef?: string;
};

/**
 * Lock the user row for the rest of the transaction. Call this FIRST in any
 * transaction that changes credits, before inserting rows that reference the user
 * (otherwise two parallel requests can deadlock).
 */
export async function lockUser(tx: Tx, userId: string) {
  const rows = await tx.$queryRaw<{ planCredits: number; topupCredits: number }[]>`
    SELECT "planCredits", "topupCredits" FROM "User" WHERE id = ${userId} FOR UPDATE`;
  if (!rows[0]) throw new AppError("User not found", 404, "NOT_FOUND");
  return rows[0]; // current balances, safe to use until the transaction ends
}

/**
 * The ONLY place that changes a user's credits.
 * Locks the user row, updates both buckets + cached total, and writes a ledger row.
 * Must be called inside a transaction.
 */
async function move(tx: Tx, m: Movement) {
  // Row lock: two requests for the same user wait for each other, so balance can't go negative.
  const user = await lockUser(tx, m.userId);

  const planCredits = user.planCredits + m.planDelta;
  const topupCredits = user.topupCredits + m.topupDelta;
  if (planCredits < 0 || topupCredits < 0) {
    throw new InsufficientCreditsError(-(m.planDelta + m.topupDelta), user.planCredits + user.topupCredits);
  }
  const credits = planCredits + topupCredits;

  await tx.user.update({ where: { id: m.userId }, data: { planCredits, topupCredits, credits } });
  return tx.creditTransaction.create({
    data: {
      userId: m.userId,
      type: m.type,
      amount: m.planDelta + m.topupDelta,
      planAmount: m.planDelta,
      topupAmount: m.topupDelta,
      balanceAfter: credits,
      description: m.description,
      jobId: m.jobId,
      stripeRef: m.stripeRef,
    },
  });
}

/** Spend credits: plan credits are used first (they expire), then top-up credits. */
export async function spendCredits(tx: Tx, userId: string, amount: number, description: string, jobId: string) {
  const user = await lockUser(tx, userId);
  if (user.planCredits + user.topupCredits < amount) {
    throw new InsufficientCreditsError(amount, user.planCredits + user.topupCredits);
  }
  const fromPlan = Math.min(user.planCredits, amount);
  return move(tx, { userId, type: "SPEND", planDelta: -fromPlan, topupDelta: -(amount - fromPlan), description, jobId });
}

/**
 * Give back exactly what a job spent, into the same buckets. Safe to call twice.
 * `reason` must be short and customer-safe (see refundReason in user-errors.ts) — it is shown
 * in the credit history as "Refund: <what was bought> (<reason>)".
 */
export async function refundJob(jobId: string, reason: string) {
  return db.$transaction(async (tx) => {
    const owner = await tx.job.findUnique({ where: { id: jobId }, select: { userId: true } });
    if (!owner) return null;
    await lockUser(tx, owner.userId);
    const job = await tx.job.findUnique({ where: { id: jobId } });
    if (!job || job.refunded) return null;
    const spend = await tx.creditTransaction.findFirst({ where: { jobId, type: "SPEND" } });
    if (!spend) return null;
    await tx.job.update({ where: { id: jobId }, data: { refunded: true } });
    return move(tx, {
      userId: job.userId,
      type: "REFUND",
      planDelta: -spend.planAmount,
      topupDelta: -spend.topupAmount,
      description: `Refund: ${shortText(spend.description, 120)} (${shortText(reason, 40)})`,
      jobId,
    });
  });
}

export async function grantSignupBonus(tx: Tx, userId: string, amount: number) {
  return move(tx, { userId, type: "SIGNUP_BONUS", planDelta: 0, topupDelta: amount, description: "Welcome bonus" });
}

export async function grantTopup(tx: Tx, userId: string, amount: number, description: string, stripeRef: string) {
  return move(tx, { userId, type: "TOPUP", planDelta: 0, topupDelta: amount, description, stripeRef });
}

/** New billing period: remove leftover plan credits, then add the new month's credits. */
export async function resetPlanCredits(tx: Tx, userId: string, newAmount: number, description: string, stripeRef: string) {
  const user = await lockUser(tx, userId);
  if (user.planCredits > 0) {
    await move(tx, {
      userId,
      type: "PLAN_EXPIRE",
      planDelta: -user.planCredits,
      topupDelta: 0,
      description: "Unused plan credits expired",
    });
  }
  if (newAmount > 0) {
    await move(tx, { userId, type: "PLAN_GRANT", planDelta: newAmount, topupDelta: 0, description, stripeRef });
  }
}

export async function expirePlanCredits(tx: Tx, userId: string, description: string) {
  const user = await lockUser(tx, userId);
  if (user.planCredits > 0) {
    await move(tx, { userId, type: "PLAN_EXPIRE", planDelta: -user.planCredits, topupDelta: 0, description });
  }
}

/**
 * Admin add/remove. Adding goes to the top-up bucket (never expires).
 * Removing takes from plan credits first, then top-up, and never below zero.
 */
export async function adminAdjust(userId: string, amount: number, note: string, adminEmail: string) {
  return db.$transaction(async (tx) => {
    const user = await lockUser(tx, userId);
    const description = `Admin (${adminEmail}): ${note || "manual adjustment"}`.slice(0, 250);
    if (amount >= 0) {
      return move(tx, { userId, type: "ADMIN_ADJUST", planDelta: 0, topupDelta: amount, description });
    }
    const remove = Math.min(-amount, user.planCredits + user.topupCredits);
    const fromPlan = Math.min(user.planCredits, remove);
    return move(tx, { userId, type: "ADMIN_ADJUST", planDelta: -fromPlan, topupDelta: -(remove - fromPlan), description });
  });
}

/** Shorten text at a word boundary ("…" added) — ledger lines must never be cut mid-word. */
function shortText(s: string, max: number) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.:;—-]+$/, "")}…`;
}
