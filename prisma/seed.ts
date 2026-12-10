/**
 * Creates an admin user and a test user.  Run:  npm run db:seed
 * Safe to run more than once (it skips users that already exist).
 */
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || "admin@fortune.test";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || "admin12345";
const TEST_EMAIL = "test@fortune.test";
const TEST_PASSWORD = "test12345";

async function createUser(email: string, password: string, name: string, role: "ADMIN" | "USER", credits: number) {
  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`• ${email} already exists — skipped`);
    return;
  }
  await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: { email, name, role, passwordHash: await bcrypt.hash(password, 10), credits, topupCredits: credits },
    });
    await tx.creditTransaction.create({
      data: { userId: user.id, type: "ADMIN_ADJUST", amount: credits, topupAmount: credits, balanceAfter: credits, description: "Seed credits" },
    });
  });
  console.log(`✓ Created ${role.toLowerCase()} ${email} / ${password} with ${credits} credits`);
}

async function main() {
  await createUser(ADMIN_EMAIL, ADMIN_PASSWORD, "Admin", "ADMIN", 10000);
  await createUser(TEST_EMAIL, TEST_PASSWORD, "Test Author", "USER", 1000);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
