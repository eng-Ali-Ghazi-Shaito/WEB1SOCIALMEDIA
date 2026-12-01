import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";

const resetCodeSelect = {
  id: true, userId: true, codeHash: true, attempts: true, expiresAt: true, usedAt: true,
} satisfies Prisma.AuthCodeSelect;

export type PendingPasswordReset = Prisma.AuthCodeGetPayload<{ select: typeof resetCodeSelect }>;

export class PasswordResetRepository {
  constructor(private readonly db: Pick<PrismaClient, "$transaction" | "authCode"> = prisma) {}

  async issueCode(email: string, codeHash: string, now: Date, cooldownBefore: Date, expiresAt: Date): Promise<boolean> {
    try {
      return await this.db.$transaction(async (tx) => {
        // Share the existing account email cooldown so switching flows cannot bypass throttling.
        const users = await tx.user.updateManyAndReturn({
          where: {
            email, emailVerifiedAt: { not: null },
            OR: [{ verificationCodeSentAt: null }, { verificationCodeSentAt: { lte: cooldownBefore } }],
          },
          data: { verificationCodeSentAt: now },
          select: { id: true },
        });
        const user = users[0];
        if (!user) return false;
        await tx.authCode.deleteMany({ where: { userId: user.id, purpose: "PASSWORD_RESET", usedAt: null } });
        await tx.authCode.create({
          data: { userId: user.id, purpose: "PASSWORD_RESET", codeHash, expiresAt },
          select: { id: true },
        });
        return true;
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async findLatestCode(email: string): Promise<PendingPasswordReset | null> {
    try {
      return await this.db.authCode.findFirst({
        where: { purpose: "PASSWORD_RESET", user: { email, emailVerifiedAt: { not: null } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: resetCodeSelect,
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async incrementAttempt(id: string, now: Date, maxAttempts: number): Promise<boolean> {
    try {
      const updated = await this.db.authCode.updateMany({
        where: { id, purpose: "PASSWORD_RESET", usedAt: null, expiresAt: { gt: now }, attempts: { lt: maxAttempts } },
        data: { attempts: { increment: 1 } },
      });
      return updated.count === 1;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async consumeCodeAndResetPassword(userId: string, codeId: string, passwordHash: string, maxAttempts: number): Promise<boolean> {
    try {
      return await this.db.$transaction(async (tx) => {
        // Issuance locks the user before replacing codes; use the same order to avoid deadlocks.
        const users = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM users WHERE id = ${userId}::uuid AND email_verified_at IS NOT NULL FOR UPDATE
        `;
        if (users.length !== 1) return false;
        // Recheck expiry after password hashing and lock waits, not at the start of the HTTP request.
        const now = new Date();
        const consumed = await tx.authCode.updateMany({
          where: {
            id: codeId, userId, purpose: "PASSWORD_RESET", usedAt: null,
            expiresAt: { gt: now }, attempts: { lt: maxAttempts },
          },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) return false;
        await tx.user.update({ where: { id: userId }, data: { passwordHash }, select: { id: true } });
        return true;
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }
}

export const passwordResetRepository = new PasswordResetRepository();
