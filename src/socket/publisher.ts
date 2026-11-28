import type {
  NotificationEventPayload,
  WebSocketServer,
} from "@/types/websockets";
import { logger } from "@/util/logger";

// This publisher lets API services send realtime events without importing Socket.IO directly.
export class SocketPublisher {
  private io: WebSocketServer | undefined;

  // The custom server calls this once when it creates the Socket.IO instance.
  attach(io: WebSocketServer): void {
    this.io = io;
  }

  // API services call this after saving a notification so connected recipients see it immediately.
  notificationNew(recipientId: string, payload: NotificationEventPayload): void {
    if (!this.io) {
      logger.warn("Notification saved while the Socket.IO server is unavailable");
      return;
    }

    this.io.to(`user:${recipientId.toLowerCase()}`).emit("notification:new", payload);
  }
}

// One shared publisher is initialized by the custom server and can be injected into API services.
export const socketPublisher = new SocketPublisher();
