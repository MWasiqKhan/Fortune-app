import { NextResponse } from "next/server";
import { route, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { editInput, runEdit } from "@/lib/services/editing";

export const maxDuration = 300;

export const POST = route(async (req: Request) => {
  const user = await requireUser();
  const input = editInput.parse(await readJson(req));
  const result = await runEdit(user.id, input);
  return NextResponse.json(result);
});
