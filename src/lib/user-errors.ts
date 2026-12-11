import { AIError } from "./ai/types";
import { AppError } from "./errors";

/**
 * The ONE place that turns internal errors into words customers see.
 * Customers never see provider names, HTTP bodies or stack traces — those go to the
 * server log and the Job record (admin panel only).
 */

/** Thrown when a job is cleaned up because it ran too long (server crash / timeout). */
export class JobTimeoutError extends Error {
  constructor() {
    super("Job timed out");
  }
}

const BUSY = "This service is busy right now. Your credits have been refunded — please try again in a few minutes.";

/** Friendly message for a failed credited action (credits are always refunded when this is shown). */
export function userMessage(err: unknown): string {
  if (err instanceof AppError) return err.message; // our own messages are already safe
  if (err instanceof AIError) {
    switch (err.code) {
      case "RATE_LIMIT":
      case "UNAVAILABLE":
      case "QUOTA":
      case "NOT_CONFIGURED":
        return BUSY;
      case "BAD_OUTPUT":
        return "The AI gave an unusable or incomplete answer. Your credits have been refunded — please try again.";
    }
  }
  if (err instanceof JobTimeoutError) return "This took too long and was stopped. Your credits have been refunded — please try again.";
  return "Something went wrong on our side. Your credits have been refunded — please try again.";
}

/** Short reason for the credit ledger, e.g. "Refund: Audiobook chapter 3 (service unavailable)". */
export function refundReason(err: unknown): string {
  if (err instanceof AIError) {
    switch (err.code) {
      case "RATE_LIMIT":
        return "service busy";
      case "UNAVAILABLE":
      case "QUOTA":
      case "NOT_CONFIGURED":
        return "service unavailable";
      case "BAD_OUTPUT":
        return "incomplete AI answer";
    }
  }
  if (err instanceof JobTimeoutError) return "timed out";
  if (err instanceof AppError && (err.code === "IMAGE_LIMIT" || err.code === "DAILY_LIMIT")) return "daily limit reached";
  if (err instanceof AppError && err.code === "IMAGE_UNAVAILABLE") return "service unavailable";
  if (err instanceof AppError && err.code === "IMAGE_FAILED") return "unusable image";
  if (err instanceof AppError && err.status === 429) return "service busy";
  return "failed";
}

/** HTTP status for a failed AI job. */
export function errorStatus(err: unknown) {
  if (err instanceof AppError) return err.status;
  return err instanceof AIError && (err.code === "RATE_LIMIT" || err.code === "QUOTA") ? 429 : 503;
}

/** Full technical detail for the Job record + server log. */
export function technicalDetail(err: unknown): string {
  // A friendly AppError may wrap the real provider error (e.g. image generation) — keep both for admins
  if (err instanceof AppError && err.cause) return `${err.code}: ${err.message}
Caused by: ${technicalDetail(err.cause)}`;
  if (err instanceof AIError) return `[${err.code}${err.provider ? ` ${err.provider}` : ""}] ${err.message}`;
  if (err instanceof Error) return `${err.name}: ${err.message}${err.stack ? `\n${err.stack.split("\n").slice(1, 6).join("\n")}` : ""}`;
  return String(err);
}
