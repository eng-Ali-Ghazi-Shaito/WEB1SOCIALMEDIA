import {
  notificationRepository,
  type NotificationRepository,
} from "@/repositories/notification.repository";

// This is the value the controller returns to the client after marking notifications read.
export interface MarkNotificationsReadResult {
  readThrough: string;
}

// This service decides the safe read cutoff and leaves database updates to the repository.
export class NotificationService {
  // Tests can provide a fake repository while the app uses the shared repository.
  constructor(
    private readonly notifications: Pick<NotificationRepository, "markReadThrough"> =
      notificationRepository,
  ) {}

  // The user ID comes from the authenticated socket, never from the event payload.
  async markReadThrough(
    recipientId: string,
    requestedCutoff: string,
  ): Promise<MarkNotificationsReadResult> {
    const now = new Date();
    const requestedDate = new Date(requestedCutoff);
    const cutoff = requestedDate > now ? now : requestedDate;

    // A future timestamp must not mark notifications created after this request as read.
    await this.notifications.markReadThrough(recipientId, cutoff, now);

    return { readThrough: cutoff.toISOString() };
  }
}

// Other layers share one service instance while tests can construct their own.
export const notificationService = new NotificationService();
