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
    return NextResponse.json({ error: friendlyValidationMessage(err), code: "VALIDATION" }, { status: 400 });
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "SERVER" }, { status: 500 });
}

/** What users call each form field (anything missing is turned from camelCase into words). */
const FIELD_LABELS: Record<string, string> = {
  extra: "the cover description",
  idea: "your idea",
  title: "the title",
  subtitle: "the subtitle",
  authorName: "the author name",
  author: "the author name",
  genre: "the genre",
  audience: "who the book is for",
  audienceNote: "the note about your readers",
  instructions: "the extra instructions",
  bookLink: "the book link",
  email: "your email",
  password: "the password",
  inviteCode: "the invite code",
  content: "the chapter text",
  summary: "the chapter summary",
  chapterCount: "the number of chapters",
  maxUses: "max uses",
};
const fieldLabel = (path: PropertyKey[]) => {
  const key = String([...path].reverse().find((p) => typeof p === "string") ?? "");
  return FIELD_LABELS[key] ?? (key ? `the ${key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase()}` : "this field");
};

/**
 * Turn a validation error into one short, friendly sentence. Never shows raw text like
 * "extra: Too big: expected string to have <=400 characters".
 */
export function friendlyValidationMessage(err: ZodError) {
  const issue = err.issues[0];
  if (!issue) return "Please check the form and try again.";
  const label = fieldLabel(issue.path);
  const i = issue as typeof issue & { maximum?: number | bigint; minimum?: number | bigint; origin?: string; format?: string; input?: unknown };
  // Messages we wrote ourselves (e.g. "Password must be at least 8 characters") are already friendly.
  const isDefault = /^(Too (big|small)|Invalid|Expected|Required|Unrecognized)/i.test(issue.message);
  if (!isDefault) return issue.message;
  switch (issue.code) {
    case "too_big":
      return i.origin === "string"
        ? `Please keep ${label} under ${Number(i.maximum).toLocaleString("en-US")} characters.`
        : i.origin === "array"
          ? `Please use at most ${Number(i.maximum)} items for ${label}.`
          : `${label[0].toUpperCase()}${label.slice(1)} can be at most ${Number(i.maximum).toLocaleString("en-US")}.`;
    case "too_small":
      return i.origin === "string"
        ? Number(i.minimum) <= 1
          ? `Please fill in ${label}.`
          : `Please write at least ${Number(i.minimum)} characters for ${label}.`
        : `${label[0].toUpperCase()}${label.slice(1)} must be at least ${Number(i.minimum)}.`;
    case "invalid_format":
      return i.format === "email" ? "Please enter a valid email address." : i.format === "url" ? "Please enter a full link starting with https://" : `Please check ${label}.`;
    case "invalid_type":
      return i.input === undefined || i.input === null || i.input === "" ? `Please fill in ${label}.` : `Please check ${label}.`;
    case "invalid_value":
      return `Please choose ${label}.`;
    default:
      return `Please check ${label} and try again.`;
  }
}
