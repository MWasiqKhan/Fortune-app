import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    // Credit transactions lock the user row, so parallel requests for the same user
    // wait in line. Give them enough time (the database may be far away).
    transactionOptions: { maxWait: 20_000, timeout: 30_000 },
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
