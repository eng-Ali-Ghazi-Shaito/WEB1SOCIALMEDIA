import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { PasswordResetRepository } from "./password-reset.repository";

function setup() {
  const user = {
    updateManyAndReturn: vi.fn().mockResolvedValue([{ id: "user-id" }]),
    update: vi.fn().mockResolvedValue({ id: "user-id" }),
  };
  const authCode = {
    deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    create: vi.fn().mockResolvedValue({ id: "code-id" }),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findFirst: vi.fn().mockResolvedValue(null),
  };
  const $queryRaw = vi.fn().mockResolvedValue([{ id: "user-id" }]);
  const tx = { user, authCode, $queryRaw };
  const $transaction = vi.fn(async (work: (transaction: typeof tx) => Promise<unknown>) => work(tx));
  const db = { authCode, $transaction } as unknown as Pick<PrismaClient, "authCode" | "$transaction">;
  return { ...tx, $transaction, repository: new PasswordResetRepository(db) };
}

describe("password reset repository guards", () => {
  it("atomically admits only a verified account outside its cooldown, replacing only unused reset codes", async () => {
    const { repository, user, authCode, $transaction } = setup();
    const now = new Date();
    const cooldown = new Date(now.getTime() - 60_000);
    const expiresAt = new Date(now.getTime() + 600_000);
    expect(await repository.issueCode("member@example.com", "hmac", now, cooldown, expiresAt)).toBe(true);
    expect($transaction).toHaveBeenCalledTimes(1);
    expect(user.updateManyAndReturn).toHaveBeenCalledWith({
      where: { email: "member@example.com", emailVerifiedAt: { not: null },
        OR: [{ verificationCodeSentAt: null }, { verificationCodeSentAt: { lte: cooldown } }] },
      data: { verificationCodeSentAt: now }, select: { id: true },
    });
    expect(authCode.deleteMany).toHaveBeenCalledWith({ where: { userId: "user-id", purpose: "PASSWORD_RESET", usedAt: null } });
    expect(authCode.create).toHaveBeenCalledWith({
      data: { userId: "user-id", purpose: "PASSWORD_RESET", codeHash: "hmac", expiresAt }, select: { id: true },
    });
  });

  it("does not delete or create a code when account eligibility or cooldown rejects issuance", async () => {
    const { repository, user, authCode } = setup();
    user.updateManyAndReturn.mockResolvedValue([]);
    expect(await repository.issueCode("member@example.com", "hmac", new Date(), new Date(), new Date())).toBe(false);
    expect(authCode.deleteMany).not.toHaveBeenCalled();
    expect(authCode.create).not.toHaveBeenCalled();
  });

  it("increments attempts only while the code remains usable and honors the affected row count", async () => {
    const { repository, authCode } = setup();
    authCode.updateMany.mockResolvedValue({ count: 0 });
    const now = new Date();
    expect(await repository.incrementAttempt("code-id", now, 5)).toBe(false);
    expect(authCode.updateMany).toHaveBeenCalledWith({
      where: { id: "code-id", purpose: "PASSWORD_RESET", usedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
      data: { attempts: { increment: 1 } },
    });
  });

  it("does not change the password when another request consumed or replaced the code", async () => {
    const { repository, authCode, user } = setup();
    authCode.updateMany.mockResolvedValue({ count: 0 });
    expect(await repository.consumeCodeAndResetPassword("user-id", "code-id", "argon2-hash", 5)).toBe(false);
    expect(user.update).not.toHaveBeenCalled();
  });

  it("rechecks expiry after the user lock, then consumes and changes the password in one transaction", async () => {
    const { repository, authCode, user, $queryRaw, $transaction } = setup();
    const lockAcquiredAt = new Date();
    $queryRaw.mockImplementation(async () => {
      lockAcquiredAt.setTime(Date.now());
      return [{ id: "user-id" }];
    });
    expect(await repository.consumeCodeAndResetPassword("user-id", "code-id", "argon2-hash", 5)).toBe(true);
    expect($transaction).toHaveBeenCalledTimes(1);
    const guard = authCode.updateMany.mock.calls[0][0];
    expect(guard.where).toEqual({
      id: "code-id", userId: "user-id", purpose: "PASSWORD_RESET", usedAt: null,
      expiresAt: { gt: expect.any(Date) }, attempts: { lt: 5 },
    });
    expect(guard.where.expiresAt.gt.getTime()).toBeGreaterThanOrEqual(lockAcquiredAt.getTime());
    expect(user.update).toHaveBeenCalledWith({ where: { id: "user-id" }, data: { passwordHash: "argon2-hash" }, select: { id: true } });
  });

  it("propagates a failed password update out of the transaction so Prisma rolls back consumption", async () => {
    const { repository, user } = setup();
    user.update.mockRejectedValue(new Error("write failed"));
    await expect(repository.consumeCodeAndResetPassword("user-id", "code-id", "argon2-hash", 5)).rejects.toThrow("write failed");
  });
});
