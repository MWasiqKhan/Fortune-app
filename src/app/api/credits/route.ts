import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";

/** Balance + credit history (latest 100). */
export const GET = route(async () => {
  const user = await requireUser();
  const transactions = await db.creditTransaction.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json({
    balance: { total: user.credits, plan: user.planCredits, topup: user.topupCredits },
    transactions,
  });
});
