import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createCheckout } from "@/lib/stripe";
import { fakeCheckout, paymentsMode } from "@/lib/fake-payments";
import { canUseSimulatedPayments } from "@/lib/access";
import { AppError } from "@/lib/errors";

const schema = z.object({ kind: z.enum(["plan", "topup"]), productId: z.string().min(1) });

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { kind, productId } = schema.parse(await readJson(req));
  if (paymentsMode() === "fake") {
    // Simulated purchases give credits for free → only admins / allowlisted testers.
    if (!canUseSimulatedPayments(user)) throw new AppError("Payments are coming soon.", 403, "PAYMENTS_SOON");
    await fakeCheckout(user.id, kind, productId);
    return NextResponse.json({ url: "/dashboard?checkout=success" });
  }
  const session = await createCheckout(user, kind, productId);
  return NextResponse.json({ url: session.url });
});
