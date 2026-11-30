import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { DeletedPostImage, PostDeletionTarget } from "@/types/post.types";
import { RecordNotFoundException } from "@/util/exceptions/repositoryExceptions";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";

type PostDatabase = {
  post: Pick<PrismaClient["post"], "findUnique" | "delete" | "create">;
  $transaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T>;
};

export type CreatedPostRow = {
  id: string;
  imageUrl: string;
  caption: string | null;
  createdAt: Date;
  author: { id: string; username: string; fullName: string; avatarUrl: string | null };
};

// Internal signal: thrown inside the transaction so the write rolls back, never leaves this file.
class RateLimitReached extends Error {}

export class PostRepository {
  constructor(private readonly db: PostDatabase = prisma) {}

  async createPost(
    authorId: string,
    imageUrl: string,
    imageKey: string,
    caption: string | null,
    limit: number,
    windowMinutes: number,
  ): Promise<CreatedPostRow | "rate-limited"> {
    try {
      return await this.db.$transaction(async (tx) => {
        // Counted first: a throw here rolls the quota row back with the post.
        if (!(await this.recordCreation(tx, authorId, limit, windowMinutes))) {
          throw new RateLimitReached();
        }
        return await tx.post.create({
          data: { authorId, imageUrl, imageKey, caption },
          select: {
            id: true,
            imageUrl: true,
            caption: true,
            createdAt: true,
            author: { select: { id: true, username: true, fullName: true, avatarUrl: true } },
          },
        });
      });
    } catch (error) {
      if (error instanceof RateLimitReached) return "rate-limited";
      throw toRepositoryError(error);
    }
  }

  // One atomic statement: the condition lives in WHERE, so two uploads at the same instant
  // cannot both pass the limit. 0 rows affected means the quota is spent.
  private async recordCreation(
    tx: Prisma.TransactionClient,
    userId: string,
    limit: number,
    windowMinutes: number,
  ): Promise<boolean> {
    const expired = Prisma.sql`quota.window_started_at <= clock_timestamp() - (${windowMinutes}::integer * INTERVAL '1 minute')`;
    const affected = await tx.$executeRaw`
      INSERT INTO post_rate_limits AS quota (user_id, created_count, window_started_at)
      VALUES (${userId}::uuid, 1, clock_timestamp())
      ON CONFLICT (user_id) DO UPDATE
      SET created_count = CASE WHEN ${expired} THEN 1 ELSE quota.created_count + 1 END,
          window_started_at = CASE WHEN ${expired} THEN clock_timestamp() ELSE quota.window_started_at END
      WHERE quota.created_count < ${limit}::integer OR ${expired}
    `;
    return affected === 1;
  }

  async findDeletionTarget(id: string): Promise<PostDeletionTarget | null> {
    try {
      return await this.db.post.findUnique({
        where: { id },
        select: { id: true, authorId: true },
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async deleteOwnedPost(id: string, authorId: string): Promise<DeletedPostImage> {
    try {
      // The owner condition also protects the write if the post changes after the service check.
      return await this.db.post.delete({
        where: { id, authorId },
        select: { imageKey: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new RecordNotFoundException("Post no longer exists", error);
      }
      throw toRepositoryError(error);
    }
  }
}

export const postRepository = new PostRepository();
