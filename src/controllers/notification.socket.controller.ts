import { getSocketAcknowledgement, sendInvalidPayload, sendSocketError } from "@/controllers/socket-ack";
import { notificationService, type NotificationService } from "@/services/Notification.service";
import type { WebSocketClient } from "@/types/websockets";
import { logger } from "@/util/logger";
import { notificationReadSchema } from "@/validations/socket.schema";

// This controller handles the client event that marks notifications as read.
export class NotificationSocketController {
  // A fake service can be passed in tests while the app uses the shared service.
  constructor(
    private readonly notifications: Pick<NotificationService, "markReadThrough"> =
      notificationService,
  ) {}

  // The authenticated socket identity decides whose notifications can be changed.
  markRead = async (
    socket: WebSocketClient,
    rawPayload: unknown,
    rawAcknowledgement: unknown,
  ): Promise<void> => {
    const acknowledge = getSocketAcknowledgement<{ readThrough: string }>(rawAcknowledgement);
    if (!acknowledge) {
      logger.warn("Socket notification:read event arrived without an acknowledgement callback");
      return;
    }

    const parsed = notificationReadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      sendInvalidPayload(acknowledge);
      return;
    }

    try {
      const result = await this.notifications.markReadThrough(
        socket.data.userId,
        parsed.data.createdAt,
      );
      acknowledge({ ok: true, data: result });
    } catch (error) {
      sendSocketError(acknowledge, error, "notification:read");
    }
  };
}

// Other layers share one controller while tests can create their own with a fake service.
export const notificationSocketController = new NotificationSocketController();
