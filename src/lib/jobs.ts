import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { lockUser, refundJob, spendCredits } from "./credits";
import { AIError, friendlyAIMessage } from "./ai";
import { AppError } from "./errors";

export type JobStart = {
  userId: string;
  type: string; // e.g. "ghostwriting.chapter"
  cost: number;
  description: string; // shown in credit history
  bookId?: string;
  input?: Prisma.InputJsonValue;
};

/** Step 1: create the job and take the credits in ONE transaction. Throws if not enough credits. */
export async function startJob(s: JobStart) {
  return db.$transaction(async (tx) => {
    await lockUser(tx, s.userId); // lock first → parallel jobs for the same user queue up instead of deadlocking
    const job = await tx.job.create({
      data: { userId: s.userId, type: s.type, cost: s.cost, bookId: s.bookId, input: s.input },
    });
    if (s.cost > 0) await spendCredits(tx, s.userId, s.cost, s.description, job.id);
    return job;
  });
}

export async function completeJob(jobId: string, provider: string | null, output: string) {
  await db.job.update({
    where: { id: jobId },
    data: { status: "SUCCEEDED", provider, output: output.slice(0, 500) },
  });
}

/** Step 3 (on failure): mark failed and refund automatically. */
export async function failJob(jobId: string, err: unknown) {
  const msg = err instanceof Error ? err.message : String(err);
  await db.job.update({ where: { id: jobId }, data: { status: "FAILED", error: msg.slice(0, 1000) } }).catch(() => {});
  await refundJob(jobId, msg.slice(0, 120)).catch((e) => console.error("[jobs] refund failed", jobId, e));
}

/**
 * Run a credited action end-to-end:
 *   take credits → run `work` → save result   (or → refund if anything throws)
 */
export async function runJob<T>(
  s: JobStart,
  work: (jobId: string) => Promise<{ result: T; provider: string | null; preview: string }>,
): Promise<T> {
  const job = await startJob(s);
  try {
    const { result, provider, preview } = await work(job.id);
    await completeJob(job.id, provider, preview);
    return result;
  } catch (err) {
    await failJob(job.id, err);
    if (err instanceof AppError) throw err;
    throw new AppError(friendlyAIMessage(err), err instanceof AIError && err.code === "RATE_LIMIT" ? 429 : 502, "AI_FAILED");
  }
}

/** Safety net: if a server crashed mid-job, refund jobs stuck in RUNNING for > 15 minutes. */
export async function refundStaleJobs(userId?: string) {
  const stale = await db.job.findMany({
    where: { status: "RUNNING", createdAt: { lt: new Date(Date.now() - 15 * 60 * 1000) }, ...(userId ? { userId } : {}) },
    select: { id: true },
    take: 50,
  });
  for (const j of stale) await failJob(j.id, new Error("Job timed out"));
}
