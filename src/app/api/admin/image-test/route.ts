import { NextResponse } from "next/server";
import { route } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { probeImageProviders } from "@/lib/ai/image";

export const maxDuration = 300;

/** Admin only: one real image request per provider, raw answer included. */
export const POST = route(async () => {
  await requireAdmin();
  return NextResponse.json(await probeImageProviders());
});
