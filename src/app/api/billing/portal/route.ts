import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createPortal } from "@/lib/stripe";
import { fakeCancel, paymentsMode } from "@/lib/fake-payments";

/** Stripe mode: opens Stripe's subscription page. Fake mode: cancels the plan right away. */
export const POST = route(async () => {
  const user = await requireUser();
  if (paymentsMode() === "fake") {
    await fakeCancel(user.id);
    return NextResponse.json({ url: "/dashboard?plan=cancelled" });
  }
  const session = await createPortal(user.id);
  return NextResponse.json({ url: session.url });
});
