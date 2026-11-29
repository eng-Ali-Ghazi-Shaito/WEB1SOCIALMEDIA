import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";
import type { UserSearchResult } from "@/types/user.types";

const credentialsSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  passwordHash: true,
  emailVerifiedAt: true,
} satisfies Prisma.UserSelect;

const myAccountSelect = {
  id: true,
  email: true,
  username: true,
  fullName: true,
  bio: true,
  avatarUrl: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const userSearchSelect = {
  id: true,
  username: true,
  fullName: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

const profileSelect = {
  id: true,
  username: true,
  fullName: true,
  bio: true,
  avatarUrl: true,
} satisfies Prisma.UserSelect;

export type ProfileRow = Prisma.UserGetPayload<{ select: typeof profileSelect }> & {
  postCount: number;
  followerCount: number;
  followingCount: number;
  isFollowing: boolean | null;
  conversationId: string | null;
  posts: { id: string; imageUrl: string; createdAt: Date }[];
};

export type MyAccountRow = Prisma.UserGetPayload<{ select: typeof myAccountSelect }> & {
  unreadNotifications: number;
  unreadConversations: number;
};

export type UserCredentials = Prisma.UserGetPayload<{ select: typeof credentialsSelect }>;

export type FollowOutcome = "ok" | "not-found" | "rate-limited";

// Internal signal: thrown inside the transaction so the write rolls back, never leaves this file.
class RateLimitReached extends Error {}

export class UserRepository {
  constructor(private readonly db = prisma) {}

  async findByIdentifier(identifier: string): Promise<UserCredentials | null> {
    // Usernames cannot contain "@" (database CHECK), so this never picks the wrong column.
    const where = identifier.includes("@") ? { email: identifier } : { username: identifier };
    try {
      return await this.db.user.findUnique({ where, select: credentialsSelect });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }


  async findMe(userId: string): Promise<MyAccountRow | null> {
    try {
      const user = await this.db.user.findUnique({ where: { id: userId }, select: myAccountSelect });
      // A valid token for a deleted account: the service turns this null into a 401.
      if (!user) return null;

      // The two counts are independent, so they run at the same time instead of one after the other.
      const [unreadNotifications, unreadConversations] = await Promise.all([
        this.countUnreadNotifications(userId),
        this.countUnreadConversations(userId),
      ]);

      return { ...user, unreadNotifications, unreadConversations };
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

    async searchUsers(q: string, take: number): Promise<UserSearchResult[]> {
    try {
      const [exact, others] = await Promise.all([
        // El mutabaqa el tamme btenjlab la7ala, la te2dar t7otta awwal.
        this.db.user.findFirst({
          where: { username: q, emailVerifiedAt: { not: null } },
          select: userSearchSelect,
        }),
        this.db.user.findMany({
          where: {
            emailVerifiedAt: { not: null },
            username: { not: q },
            OR: [
              { username: { startsWith: q } },
              { fullName: { startsWith: q, mode: "insensitive" } },
            ],
          },
          select: userSearchSelect,
          orderBy: { username: "asc" },
          take,
        }),
      ]);

      return exact ? [exact, ...others].slice(0, take) : others;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async findProfile(
    username: string,
    viewerId: string,
    cursor: { createdAt: Date; id: string } | undefined,
    take: number,
  ): Promise<ProfileRow | null> {
    try {
      const user = await this.db.user.findFirst({
        where: { username, emailVerifiedAt: { not: null } },
        select: profileSelect,
      });
      // Missing or unverified: the service turns this null into a 404.
      if (!user) return null;

      const isMe = user.id === viewerId;

      const [postCount, followerCount, followingCount, followRows, conversation, posts] =
        await Promise.all([
          this.db.post.count({ where: { authorId: user.id } }),
          this.db.follow.count({ where: { followingId: user.id } }),
          this.db.follow.count({ where: { followerId: user.id } }),
          // On my own profile these have no meaning, so the database is never asked.
          isMe ? 0 : this.db.follow.count({
            where: { followerId: viewerId, followingId: user.id },
          }),
          isMe ? null : this.findConversationWith(viewerId, user.id),
          this.db.post.findMany({
            where: {
              authorId: user.id,
              // Keyset page: posts older than the cursor; id breaks a timestamp tie.
              ...(cursor
                ? {
                    OR: [
                      { createdAt: { lt: cursor.createdAt } },
                      { createdAt: cursor.createdAt, id: { lt: cursor.id } },
                    ],
                  }
                : {}),
            },
            select: { id: true, imageUrl: true, createdAt: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take,
          }),
        ]);

      return {
        ...user,
        postCount,
        followerCount,
        followingCount,
        isFollowing: isMe ? null : followRows > 0,
        conversationId: conversation?.id ?? null,
        posts,
      };
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  // A pair is stored with user_a_id < user_b_id, so the two ids are ordered before the lookup.
  private findConversationWith(viewerId: string, otherId: string) {
    const [userAId, userBId] = [viewerId.toLowerCase(), otherId.toLowerCase()].sort();
    return this.db.conversation.findFirst({ where: { userAId, userBId }, select: { id: true } });
  }

  async setFollow(
    followerId: string,
    followingId: string,
    following: boolean,
    limit: number,
    windowMinutes: number,
  ): Promise<FollowOutcome> {
    try {
      return await this.db.$transaction(async (tx) => {
        const target = await tx.user.findFirst({
          where: { id: followingId, emailVerifiedAt: { not: null } },
          select: { id: true },
        });
        // Missing or unverified: the service turns this into a 404.
        if (!target) return "not-found";

        // skipDuplicates: a double click leaves one row instead of raising a unique error.
        const changed = following
          ? (await tx.follow.createMany({ data: { followerId, followingId }, skipDuplicates: true }))
              .count === 1
          : (await tx.follow.deleteMany({ where: { followerId, followingId } })).count === 1;

        // Repeating the same request changes nothing, so it spends no quota.
        if (!changed) return "ok";

        // Thrown, not returned: the throw rolls the follow row back with it.
        if (!(await this.recordChange(tx, followerId, limit, windowMinutes))) {
          throw new RateLimitReached();
        }

        const notification = { recipientId: followingId, actorId: followerId, type: "FOLLOW" } as const;
        if (following) {
          await tx.notification.createMany({ data: notification, skipDuplicates: true });
        } else {
          // Unfollowing removes the matching notification too (PRD section 10).
          await tx.notification.deleteMany({ where: notification });
        }

        return "ok";
      });
    } catch (error) {
      if (error instanceof RateLimitReached) return "rate-limited";
      throw toRepositoryError(error);
    }
  }

  // One atomic statement: the condition lives in WHERE, so two requests at the same instant
  // cannot both pass the limit. 0 rows affected means the quota is spent.
  private async recordChange(
    tx: Prisma.TransactionClient,
    userId: string,
    limit: number,
    windowMinutes: number,
  ): Promise<boolean> {
    const expired = Prisma.sql`quota.window_started_at <= clock_timestamp() - (${windowMinutes}::integer * INTERVAL '1 minute')`;
    const affected = await tx.$executeRaw`
      INSERT INTO follow_rate_limits AS quota (user_id, change_count, window_started_at)
      VALUES (${userId}::uuid, 1, clock_timestamp())
      ON CONFLICT (user_id) DO UPDATE
      SET change_count = CASE WHEN ${expired} THEN 1 ELSE quota.change_count + 1 END,
          window_started_at = CASE WHEN ${expired} THEN clock_timestamp() ELSE quota.window_started_at END
      WHERE quota.change_count < ${limit}::integer OR ${expired}
    `;
    return affected === 1;
  }

  private countUnreadNotifications(userId: string): Promise<number> {
    return this.db.notification.count({ where: { recipientId: userId, readAt: null } });
  }

  // Unread = the other person wrote after my own last read time, the same rule API #15 uses.
  // It compares two columns of the same row, which the Prisma query API cannot express, so it is SQL.
  // COUNT(*)::int because PostgreSQL counts as bigint, which arrives in Node as a BigInt JSON cannot hold.
  private async countUnreadConversations(userId: string): Promise<number> {
    const [row] = await this.db.$queryRaw<{ count: number }[]>`
      SELECT COUNT(*)::int AS count
      FROM conversations AS c
      WHERE (c.user_a_id = ${userId}::uuid OR c.user_b_id = ${userId}::uuid)
        AND EXISTS (
          SELECT 1
          FROM messages AS m
          WHERE m.conversation_id = c.id
            AND m.sender_id <> ${userId}::uuid
            AND (
              CASE WHEN c.user_a_id = ${userId}::uuid THEN c.user_a_last_read_at ELSE c.user_b_last_read_at END IS NULL
              OR m.created_at > CASE WHEN c.user_a_id = ${userId}::uuid THEN c.user_a_last_read_at ELSE c.user_b_last_read_at END
            )
        )
    `;
    return row?.count ?? 0;
  }
}

export const userRepository = new UserRepository();
