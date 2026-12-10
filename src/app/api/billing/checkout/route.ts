import { NextResponse } from "next/server";
import { z } from "zod";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { createCheckout } from "@/lib/stripe";
import { fakeCheckout, paymentsMode } from "@/lib/fake-payments";

const schema = z.object({ kind: z.enum(["plan", "topup"]), productId: z.string().min(1) });

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const { kind, productId } = schema.parse(await readJson(req));
  if (paymentsMode() === "fake") {
    await fakeCheckout(user.id, kind, productId);
    return NextResponse.json({ url: "/dashboard?checkout=success" });
  }
  const session = await createCheckout(user, kind, productId);
  return NextResponse.json({ url: session.url });
});
