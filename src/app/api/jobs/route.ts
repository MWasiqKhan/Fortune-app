import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";

export const GET = route(async () => {
  const user = await requireUser();
  const jobs = await db.job.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 50,
    // No `error` or `provider` here: technical details are for the admin panel only.
    select: { id: true, type: true, status: true, cost: true, refunded: true, createdAt: true, bookId: true },
  });
  return NextResponse.json({ jobs });
});
