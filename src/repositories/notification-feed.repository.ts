import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { NotificationListItem } from "@/types/notification.types";
import type { CreatedAtCursor } from "@/types/pagination.types";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";

type NotificationRow = Omit<NotificationListItem, "createdAt"> & { createdAt: Date };

export class NotificationFeedRepository {
  constructor(private readonly db: Pick<PrismaClient, "$queryRaw"> = prisma) {}

  async findPage(
    recipientId: string,
    cursor: CreatedAtCursor | undefined,
    take: number,
  ): Promise<NotificationRow[]> {
    const beforeCursor = cursor
      ? Prisma.sql`AND (notice.created_at, notice.id) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
      : Prisma.empty;

    try {
      return await this.db.$queryRaw<NotificationRow[]>`
        SELECT notice.id, notice.type::text AS type, notice.read_at IS NOT NULL AS "read",
               notice.created_at AT TIME ZONE 'UTC' AS "createdAt",
               jsonb_build_object('id', actor.id, 'username', actor.username, 'avatarUrl', actor.avatar_url) AS actor,
               CASE WHEN post.id IS NOT NULL THEN
                 jsonb_build_object('id', post.id, 'imageUrl', post.image_url)
               END AS post
        FROM notifications AS notice
        JOIN users AS actor ON actor.id = notice.actor_id
        LEFT JOIN posts AS post ON post.id = notice.post_id
        WHERE notice.recipient_id = ${recipientId}::uuid
        ${beforeCursor}
        ORDER BY notice.created_at DESC, notice.id DESC
        LIMIT ${take}
      `;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }
}

export const notificationFeedRepository = new NotificationFeedRepository();
