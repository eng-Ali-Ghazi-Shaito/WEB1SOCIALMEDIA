import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { SignupDto } from "@/types/auth.types";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";
import { UniqueConstraintException } from "@/util/exceptions/repositoryExceptions";

const signupUserSelect = {
  id: true,
  username: true,
  fullName: true,
} satisfies Prisma.UserSelect;

const verificationSelect = {
  id: true,
  userId: true,
  codeHash: true,
  attempts: true,
  expiresAt: true,
  usedAt: true,
  user: {
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
      username: true,
      fullName: true,
    },
  },
} satisfies Prisma.AuthCodeSelect;

export type PendingVerification = Prisma.AuthCodeGetPayload<{ select: typeof verificationSelect }>;
export type SignupUser = Prisma.UserGetPayload<{ select: typeof signupUserSelect }>;

export class AuthenticationRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  async deleteExpiredLoginRateLimits(cutoff: Date): Promise<void> {
    try {
      await this.db.loginRateLimit.deleteMany({ where: { windowStartedAt: { lt: cutoff } } });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async admitLoginAttempt(ipHash: string, now: Date, windowStartedBefore: Date, limit: number): Promise<boolean> {
    try {
      const changed = await this.db.$executeRaw`
        INSERT INTO login_rate_limits AS quota (ip_hash, attempt_count, window_started_at)
        VALUES (${ipHash}, 1, ${now})
        ON CONFLICT (ip_hash) DO UPDATE
        SET attempt_count = CASE
              WHEN quota.window_started_at <= ${windowStartedBefore} THEN 1
              ELSE quota.attempt_count + 1
            END,
            window_started_at = CASE
              WHEN quota.window_started_at <= ${windowStartedBefore} THEN ${now}
              ELSE quota.window_started_at
            END
        WHERE quota.window_started_at <= ${windowStartedBefore}
          OR quota.attempt_count < ${limit}
      `;
      return changed === 1;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async findSignupConflicts(
    email: string,
    username: string,
  ): Promise<{ emailTaken: boolean; usernameTaken: boolean }> {
    try {
      const [emailMatch, usernameMatch] = await Promise.all([
        this.db.user.findUnique({ where: { email }, select: { id: true } }),
        this.db.user.findUnique({ where: { username }, select: { id: true } }),
      ]);
      return { emailTaken: emailMatch !== null, usernameTaken: usernameMatch !== null };
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async createPendingAccount(
    dto: SignupDto,
    passwordHash: string,
    codeHash: string,
    sentAt: Date,
    expiresAt: Date,
  ): Promise<SignupUser> {
    try {
      return await this.db.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            username: dto.username,
            fullName: dto.fullName,
            passwordHash,
            verificationCodeSentAt: sentAt,
          },
          select: signupUserSelect,
        });

        // Keep code replacement atomic with account creation so an old unused code cannot remain valid.
        await tx.authCode.deleteMany({
          where: { userId: user.id, purpose: "EMAIL_VERIFY", usedAt: null },
        });
        await tx.authCode.create({
          data: { userId: user.id, purpose: "EMAIL_VERIFY", codeHash, expiresAt },
          select: { id: true },
        });
        return user;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new UniqueConstraintException("Email or username already taken", error);
      }
      throw toRepositoryError(error);
    }
  }

  async issueResendVerificationCode(
    email: string,
    codeHash: string,
    now: Date,
    cooldownBefore: Date,
    expiresAt: Date,
  ): Promise<boolean> {
    try {
      return await this.db.$transaction(async (tx) => {
        const pendingUser = await tx.user.findUnique({ where: { email }, select: { id: true } });
        if (!pendingUser) return false;

        // The conditional update is the rate-limit gate, so concurrent requests cannot both send a code.
        const admitted = await tx.user.updateMany({
          where: {
            id: pendingUser.id,
            emailVerifiedAt: null,
            OR: [
              { verificationCodeSentAt: null },
              { verificationCodeSentAt: { lte: cooldownBefore } },
            ],
          },
          data: { verificationCodeSentAt: now },
        });
        if (admitted.count !== 1) return false;

        await tx.authCode.deleteMany({
          where: { userId: pendingUser.id, purpose: "EMAIL_VERIFY", usedAt: null },
        });
        await tx.authCode.create({
          data: {
            userId: pendingUser.id,
            purpose: "EMAIL_VERIFY",
            codeHash,
            expiresAt,
          },
          select: { id: true },
        });
        return true;
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async findLatestVerification(email: string): Promise<PendingVerification | null> {
    try {
      return await this.db.authCode.findFirst({
        where: { purpose: "EMAIL_VERIFY", user: { email } },
        orderBy: { createdAt: "desc" },
        select: verificationSelect,
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async incrementVerificationAttempt(codeId: string, now: Date, maxAttempts: number): Promise<boolean> {
    try {
      const result = await this.db.authCode.updateMany({
        where: {
          id: codeId,
          purpose: "EMAIL_VERIFY",
          usedAt: null,
          expiresAt: { gt: now },
          attempts: { lt: maxAttempts },
        },
        data: { attempts: { increment: 1 } },
      });
      return result.count === 1;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async consumeVerificationAndVerifyUser(
    userId: string,
    codeId: string,
    now: Date,
    maxAttempts: number,
  ): Promise<SignupUser | null> {
    try {
      return await this.db.$transaction(async (tx) => {
        const consumed = await tx.authCode.updateMany({
          where: {
            id: codeId,
            userId,
            purpose: "EMAIL_VERIFY",
            usedAt: null,
            expiresAt: { gt: now },
            attempts: { lt: maxAttempts },
          },
          data: { usedAt: now },
        });
        if (consumed.count !== 1) return null;

        const verified = await tx.user.updateMany({
          where: { id: userId, emailVerifiedAt: null },
          data: { emailVerifiedAt: now },
        });
        if (verified.count !== 1) return null;

        return tx.user.findUnique({ where: { id: userId }, select: signupUserSelect });
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }
}

export const authenticationRepository = new AuthenticationRepository();
