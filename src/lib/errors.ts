import { NextResponse } from "next/server";
import { ZodError } from "zod";

/** An error that is safe to show to the user. */
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
    public code = "BAD_REQUEST",
  ) {
    super(message);
  }
}

export class InsufficientCreditsError extends AppError {
  constructor(needed: number, balance: number) {
    super(
      `You need ${needed} credits for this, but you have ${balance}. Please top up or upgrade your plan.`,
      402,
      "INSUFFICIENT_CREDITS",
    );
  }
}

/** Turn any thrown error into a JSON response for API routes. */
export function errorResponse(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  if (err instanceof ZodError) {
    const msg = err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join(", ");
    return NextResponse.json({ error: msg, code: "VALIDATION" }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "SERVER" }, { status: 500 });
}
