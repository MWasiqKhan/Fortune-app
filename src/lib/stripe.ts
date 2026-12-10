import "server-only";
import { APP_NAME } from "./brand";
import Stripe from "stripe";
import { Prisma } from "@prisma/client";
import { db } from "./db";
import { getPlan, getTopup, PLANS } from "./config";
import { expirePlanCredits, grantTopup, resetPlanCredits } from "./credits";
import { AppError } from "./errors";
import type { CurrentUser } from "./auth";

let client: Stripe | null = null;

export function stripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new AppError("Payments are not set up yet (STRIPE_SECRET_KEY missing).", 503, "STRIPE_NOT_CONFIGURED");
  if (!key.startsWith("sk_test_") && process.env.STRIPE_ALLOW_LIVE !== "true") {
    throw new AppError("Only Stripe TEST keys (sk_test_...) are allowed in this version.", 503, "STRIPE_LIVE_BLOCKED");
  }
  client ??= new Stripe(key);
  return client;
}

export const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");

async function ensureCustomer(user: CurrentUser) {
  const existing = await db.user.findUnique({ where: { id: user.id }, select: { stripeCustomerId: true } });
  if (existing?.stripeCustomerId) return existing.stripeCustomerId;
  const customer = await stripe().customers.create({ email: user.email, name: user.name ?? undefined, metadata: { userId: user.id } });
  await db.user.update({ where: { id: user.id }, data: { stripeCustomerId: customer.id } });
  return customer.id;
}

/**
 * Checkout for a plan or a top-up pack. Prices come from config.ts (no need
 * to create products in the Stripe dashboard).
 */
export async function createCheckout(user: CurrentUser, kind: "plan" | "topup", productId: string) {
  const customer = await ensureCustomer(user);
  const base = {
    customer,
    client_reference_id: user.id,
    success_url: `${appUrl()}/dashboard?checkout=success`,
    cancel_url: `${appUrl()}/pricing?checkout=cancelled`,
  } satisfies Stripe.Checkout.SessionCreateParams;

  if (kind === "plan") {
    const plan = PLANS.find((p) => p.id === productId && p.priceUsd > 0);
    if (!plan) throw new AppError("Unknown plan.");
    const current = await db.user.findUnique({ where: { id: user.id }, select: { stripeSubscriptionId: true } });
    if (current?.stripeSubscriptionId) {
      throw new AppError("You already have a plan. Use 'Manage subscription' to change or cancel it.", 409, "HAS_SUBSCRIPTION");
    }
    return stripe().checkout.sessions.create({
      ...base,
      mode: "subscription",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(plan.priceUsd * 100),
            recurring: { interval: "month" },
            product_data: { name: `${APP_NAME} ${plan.name} — ${plan.monthlyCredits} credits/month` },
          },
        },
      ],
      metadata: { userId: user.id, kind: "plan", productId: plan.id },
      subscription_data: { metadata: { userId: user.id, planId: plan.id } },
    });
  }

  const pack = getTopup(productId);
  if (!pack) throw new AppError("Unknown top-up pack.");
  return stripe().checkout.sessions.create({
    ...base,
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: Math.round(pack.priceUsd * 100),
          product_data: { name: `${pack.credits} credits (top-up, never expire)` },
        },
      },
    ],
    metadata: { userId: user.id, kind: "topup", productId: pack.id },
  });
}

/** Stripe-hosted page where users change card / cancel their plan. */
export async function createPortal(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { stripeCustomerId: true } });
  if (!user?.stripeCustomerId) throw new AppError("You don't have a subscription yet.");
  return stripe().billingPortal.sessions.create({ customer: user.stripeCustomerId, return_url: `${appUrl()}/dashboard` });
}

const isUniqueViolation = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/* ------------------------------ Webhooks ------------------------------ */

export async function handleStripeEvent(event: Stripe.Event) {
  // Guard 1: never process the same event twice.
  const seen = await db.stripeEvent.findUnique({ where: { id: event.id } });
  if (seen) return "duplicate";

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await onCheckoutCompleted(event.data.object as Stripe.Checkout.Session);
      break;
    case "invoice.paid":
      await onInvoicePaid(event.data.object as Stripe.Invoice);
      break;
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
      await onSubscriptionChanged(event.data.object as Stripe.Subscription, event.type === "customer.subscription.deleted");
      break;
    default:
      break;
  }

  await db.stripeEvent.create({ data: { id: event.id, type: event.type } }).catch((e) => {
    if (!isUniqueViolation(e)) throw e;
  });
  return "ok";
}

async function onCheckoutCompleted(session: Stripe.Checkout.Session) {
  const userId = session.metadata?.userId ?? session.client_reference_id;
  if (!userId) return;

  if (session.mode === "subscription") {
    // Credits for subscriptions are given on `invoice.paid`. Here we only link the subscription.
    const subId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (subId) {
      await db.user.update({
        where: { id: userId },
        data: { stripeSubscriptionId: subId, plan: session.metadata?.productId ?? "free" },
      });
    }
    return;
  }

  if (session.mode === "payment" && session.payment_status === "paid") {
    const pack = getTopup(session.metadata?.productId ?? "");
    if (!pack) return;
    try {
      // Guard 2: stripeRef is UNIQUE, so the same Checkout Session can never be credited twice.
      await db.$transaction(async (tx) => {
        await grantTopup(tx, userId, pack.credits, `Top-up: ${pack.credits} credits`, session.id);
        await tx.payment.create({
          data: {
            userId,
            stripeRef: session.id,
            kind: "topup",
            productId: pack.id,
            amountCents: session.amount_total ?? Math.round(pack.priceUsd * 100),
            currency: session.currency ?? "usd",
          },
        });
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
}

async function onInvoicePaid(invoice: Stripe.Invoice) {
  if (!invoice.id) return;
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  if (!customerId) return;
  const user = await db.user.findUnique({ where: { stripeCustomerId: customerId } });
  if (!user) return;

  // Find the active subscription for this customer (works across Stripe API versions).
  const subs = await stripe().subscriptions.list({ customer: customerId, status: "all", limit: 5 });
  const sub = subs.data.find((s) => ["active", "trialing"].includes(s.status)) ?? subs.data[0];
  if (!sub) return;
  const plan = getPlan(sub.metadata?.planId);
  if (plan.id === "free") return;

  const periodEnd = sub.items.data[0]?.current_period_end;
  try {
    await db.$transaction(async (tx) => {
      // Monthly reset: old plan credits expire, new month's credits are added. invoice.id is the unique key.
      await resetPlanCredits(tx, user.id, plan.monthlyCredits, `${plan.name} plan: ${plan.monthlyCredits} monthly credits`, invoice.id!);
      await tx.user.update({
        where: { id: user.id },
        data: {
          plan: plan.id,
          stripeSubscriptionId: sub.id,
          planRenewsAt: periodEnd ? new Date(periodEnd * 1000) : null,
        },
      });
      await tx.payment.create({
        data: {
          userId: user.id,
          stripeRef: invoice.id!,
          kind: "subscription",
          productId: plan.id,
          amountCents: invoice.amount_paid,
          currency: invoice.currency,
        },
      });
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e; // already credited for this invoice
  }
}

async function onSubscriptionChanged(sub: Stripe.Subscription, deleted: boolean) {
  const user = await db.user.findFirst({ where: { stripeSubscriptionId: sub.id } });
  if (!user) return;
  const ended = deleted || ["canceled", "unpaid", "incomplete_expired"].includes(sub.status);
  if (ended) {
    await db.$transaction(async (tx) => {
      await expirePlanCredits(tx, user.id, "Subscription ended — plan credits removed");
      await tx.user.update({
        where: { id: user.id },
        data: { plan: "free", stripeSubscriptionId: null, planRenewsAt: null },
      });
    });
    return;
  }
  const periodEnd = sub.items.data[0]?.current_period_end;
  if (periodEnd) await db.user.update({ where: { id: user.id }, data: { planRenewsAt: new Date(periodEnd * 1000) } });
}
