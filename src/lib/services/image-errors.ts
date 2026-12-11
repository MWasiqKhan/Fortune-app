import "server-only";
import { ImageGenerationError } from "../ai/image";
import { AppError } from "../errors";

/** A provider that will not work again today: no paid credit left, or the free daily allowance used up. */
const outForToday = (e: { code: string; message: string }) => e.code === "QUOTA" || (e.code === "RATE_LIMIT" && /daily|allocation|quota|credit/i.test(e.message));

/**
 * The error customers see when every image provider failed. The raw provider errors stay in
 * the Job record (admin only). "Try again in a few minutes" is only said when that can help.
 */
export function imageFailure(err: unknown, what = "picture"): unknown {
  if (!(err instanceof ImageGenerationError)) return err;
  const out = err.errors.every(outForToday)
    ? new AppError(
        `New ${what}s can't be made today — the image service has reached its limit. Your credits were refunded. Please try again tomorrow${what === "cover" ? ", or upload your own picture (free)" : ""}.`,
        429,
        "IMAGE_LIMIT",
      )
    : err.primary?.code === "BAD_OUTPUT"
      ? new AppError("The image service gave an unusable picture. Your credits were refunded — please try again.", 502, "IMAGE_FAILED")
      : new AppError("Image service is temporarily unavailable. Your credits were refunded — please try again in a few minutes.", 503, "IMAGE_UNAVAILABLE");
  out.cause = err;
  return out;
}
