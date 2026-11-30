import { NOTIFICATION_PAGE_SIZE } from "@/config/constants";
import { notificationFeedRepository, type NotificationFeedRepository } from "@/repositories/notification-feed.repository";
import type { NotificationPage } from "@/types/notification.types";
import type { CreatedAtPageQuery } from "@/types/pagination.types";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { ServiceUnavailableException } from "@/util/exceptions/http/ServiceUnavailableException";

export class NotificationFeedService {
  constructor(private readonly notifications: Pick<NotificationFeedRepository, "findPage"> = notificationFeedRepository) {}

  async listNotifications(recipientId: string, query: CreatedAtPageQuery): Promise<NotificationPage> {
    try {
      const rows = await this.notifications.findPage(recipientId, query.cursor, NOTIFICATION_PAGE_SIZE + 1);
      const notifications = rows.slice(0, NOTIFICATION_PAGE_SIZE).map(({ createdAt, ...notification }) => ({
        ...notification,
        createdAt: createdAt.toISOString(),
      }));
      const last = notifications.at(-1);
      const nextCursor = rows.length > NOTIFICATION_PAGE_SIZE && last
        ? `${last.createdAt}_${last.id}`
        : null;
      return { notifications, nextCursor };
    } catch (error) {
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }
}

export const notificationFeedService = new NotificationFeedService();
