import type { Prisma } from "@/generated/prisma/client";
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
  ): Promise<boolean | null> {
    try {
      const target = await this.db.user.findFirst({
        where: { id: followingId, emailVerifiedAt: { not: null } },
        select: { id: true },
      });
      // Missing or unverified: the service turns this null into a 404.
      if (!target) return null;

      if (following) {
        await this.db.$transaction([
          // skipDuplicates: a double click leaves one row instead of raising a unique error.
          this.db.follow.createMany({ data: { followerId, followingId }, skipDuplicates: true }),
          this.db.notification.createMany({
            data: { recipientId: followingId, actorId: followerId, type: "FOLLOW" },
            skipDuplicates: true,
          }),
        ]);
      } else {
        await this.db.$transaction([
          this.db.follow.deleteMany({ where: { followerId, followingId } }),
          // Unfollowing removes the matching notification too (PRD section 10).
          this.db.notification.deleteMany({
            where: { recipientId: followingId, actorId: followerId, type: "FOLLOW" },
          }),
        ]);
      }

      return following;
    } catch (error) {
      throw toRepositoryError(error);
    }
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
