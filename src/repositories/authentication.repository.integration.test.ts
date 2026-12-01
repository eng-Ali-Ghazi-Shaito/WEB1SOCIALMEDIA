import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, describe, expect, it } from "vitest";

import { PrismaClient } from "@/generated/prisma/client";
import { AuthenticationRepository } from "./authentication.repository";

const databaseUrl = process.env.API18_TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("login rate limit database gate", () => {
  const adapter = new PrismaPg({ connectionString: databaseUrl! });
  const db = new PrismaClient({ adapter });
  const repository = new AuthenticationRepository(db);
  const ipHash = "a".repeat(64);

  afterAll(async () => {
    await db.loginRateLimit.deleteMany({ where: { ipHash } });
    await db.$disconnect();
  });

  it("admits only the configured number of concurrent requests and resets the next window", async () => {
    const now = new Date();
    const windowStartedBefore = new Date(now.getTime() - 15 * 60_000);
    const attempts = await Promise.all(
      Array.from({ length: 65 }, () => repository.admitLoginAttempt(ipHash, now, windowStartedBefore, 60)),
    );

    expect(attempts.filter(Boolean)).toHaveLength(60);
    expect(await db.loginRateLimit.findUnique({ where: { ipHash } })).toMatchObject({ attemptCount: 60 });

    const nextWindow = new Date(now.getTime() + 16 * 60_000);
    expect(await repository.admitLoginAttempt(
      ipHash,
      nextWindow,
      new Date(nextWindow.getTime() - 15 * 60_000),
      60,
    )).toBe(true);
    expect(await db.loginRateLimit.findUnique({ where: { ipHash } })).toMatchObject({ attemptCount: 1 });
  });
});
