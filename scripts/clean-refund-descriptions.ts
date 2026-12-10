/**
 * ONE-TIME CLEANUP: old refund rows in the credit history contain raw provider errors, e.g.
 *   "Refund: openai-tts account has no credit left: { "error": { ...".
 * This rewrites ONLY the `description` text of REFUND rows to the new clean format:
 *   "Refund: <what was bought> (<short reason>)"
 * Amounts, balances and everything else stay exactly the same. The full technical error
 * is still in the Job record (admin panel).
 *
 *   Preview (changes nothing):   npx tsx scripts/clean-refund-descriptions.ts
 *   Apply the changes:           npx tsx scripts/clean-refund-descriptions.ts --apply
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const APPLY = process.argv.includes("--apply");

function reason(text: string) {
  if (/timed out/i.test(text)) return "timed out";
  if (/free cover-design limit|daily limit|IMAGE_LIMIT/i.test(text)) return "daily limit reached";
  if (/rate limit|\b429\b|\b413\b|busy/i.test(text)) return "service busy";
  if (/no credit left|insufficient_quota|unavailable|network error|not available|rejected the API key|not set|not configured|no .*provider/i.test(text))
    return "service unavailable";
  if (/invalid JSON|unusable|incomplete|empty|returned no|cut off|BAD_OUTPUT/i.test(text)) return "incomplete AI answer";
  return "failed";
}

async function main() {
  const refunds = await db.creditTransaction.findMany({
    where: { type: "REFUND", jobId: { not: null } },
    select: { id: true, description: true, jobId: true, job: { select: { error: true } } },
    orderBy: { createdAt: "asc" },
  });
  const spends = await db.creditTransaction.findMany({
    where: { type: "SPEND", jobId: { in: refunds.map((r) => r.jobId!) } },
    select: { jobId: true, description: true },
  });
  const spendBy = new Map(spends.map((s) => [s.jobId!, s.description]));

  const changes: { id: string; from: string; to: string }[] = [];
  for (const r of refunds) {
    const bought = spendBy.get(r.jobId!);
    if (!bought) continue;
    const to = `Refund: ${bought} (${reason(`${r.description} ${r.job?.error ?? ""}`)})`.slice(0, 250);
    if (to !== r.description) changes.push({ id: r.id, from: r.description, to });
  }

  console.log(`${refunds.length} refund rows checked, ${changes.length} to clean.\n`);
  for (const c of changes) console.log(`- ${c.from.slice(0, 110)}\n  → ${c.to}\n`);

  if (!APPLY) {
    console.log("Preview only — nothing was changed. Run again with --apply to save these changes.");
    return;
  }
  for (const c of changes) await db.creditTransaction.update({ where: { id: c.id }, data: { description: c.to } });
  console.log(`✓ Updated ${changes.length} rows.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
