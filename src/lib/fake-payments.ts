import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { getTopup, PLANS } from "./config";
import { expirePlanCredits, grantTopup, resetPlanCredits } from "./credits";
import { AppError } from "./errors";
import { canUseSimulatedPayments } from "./access";

/**
 * Payments mode:
 *  - "stripe": real Stripe Checkout (test mode)
 *  - "fake":   no card needed — clicking Buy instantly gives the credits. Only for admins and
 *              TEST_USER_EMAILS, and only when SIMULATED_PAYMENTS=true (see canUseSimulatedPayments).
 *              Everyone else sees "Payments coming soon".
 * Default: "stripe" if STRIPE_SECRET_KEY is set, otherwise "fake".
 */
export function paymentsMode(): "stripe" | "fake" {
  const mode = process.env.PAYMENTS_MODE?.toLowerCase();
  if (mode === "fake" || mode === "stripe") return mode;
  return process.env.STRIPE_SECRET_KEY ? "stripe" : "fake";
}

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

/** Simulated purchase. Uses the same credit functions as the real Stripe webhook. */
export async function fakeCheckout(userId: string, kind: "plan" | "topup", productId: string) {
  const ref = `fake_${randomUUID()}`;

  if (kind === "topup") {
    const pack = getTopup(productId);
    if (!pack) throw new AppError("Unknown top-up pack.");
    await db.$transaction(async (tx) => {
      await grantTopup(tx, userId, pack.credits, `Top-up: ${pack.credits} credits (test payment)`, ref);
      await tx.payment.create({
        data: { userId, stripeRef: ref, kind: "topup", productId: pack.id, amountCents: Math.round(pack.priceUsd * 100), fake: true },
      });
    });
    return;
  }

  const plan = PLANS.find((p) => p.id === productId && p.priceUsd > 0);
  if (!plan) throw new AppError("Unknown plan.");
  await db.$transaction(async (tx) => {
    await resetPlanCredits(tx, userId, plan.monthlyCredits, `${plan.name} plan: ${plan.monthlyCredits} monthly credits (test payment)`, ref);
    await tx.user.update({ where: { id: userId }, data: { plan: plan.id, planRenewsAt: new Date(Date.now() + PERIOD_MS) } });
    await tx.payment.create({
      data: { userId, stripeRef: ref, kind: "subscription", productId: plan.id, amountCents: Math.round(plan.priceUsd * 100), fake: true },
    });
  });
}

/** Simulated cancel: back to Free, plan credits removed. */
export async function fakeCancel(userId: string) {
  await db.$transaction(async (tx) => {
    await expirePlanCredits(tx, userId, "Plan cancelled — plan credits removed");
    await tx.user.update({ where: { id: userId }, data: { plan: "free", planRenewsAt: null, stripeSubscriptionId: null } });
  });
}

/**
 * Simulated monthly renewal: when the period is over, reset plan credits (like a paid invoice would).
 * People who may no longer use simulated payments are moved back to Free instead (no free refills).
 */
export async function renewFakePlanIfDue(userId: string) {
  if (paymentsMode() !== "fake") return;
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, role: true, plan: true, planRenewsAt: true, stripeSubscriptionId: true },
  });
  if (!user || user.plan === "free" || user.stripeSubscriptionId || !user.planRenewsAt || user.planRenewsAt > new Date()) return;
  if (canUseSimulatedPayments(user)) await fakeCheckout(userId, "plan", user.plan);
  else await fakeCancel(userId);
}
