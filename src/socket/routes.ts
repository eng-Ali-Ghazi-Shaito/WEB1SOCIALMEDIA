import { chatSocketController } from "@/controllers/chat.socket.controller";
import { notificationSocketController } from "@/controllers/notification.socket.controller";
import type { WebSocketServer } from "@/types/websockets";

// Socket.IO events use this file as their route layer; they do not use a REST route.ts file.
export function registerSocketRoutes(io: WebSocketServer): void {
  // This callback runs only after the socket's cookie has been verified.
  io.on("connection", (socket) => {
    // An open socket must not outlive the access token used to authenticate it.
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.tokenExpiresAt * 1000 - Date.now()),
    );
    expiryTimer.unref();
    socket.once("disconnect", () => clearTimeout(expiryTimer));

    // This private room lets future user-wide events reach all of this user's devices.
    void socket.join(`user:${socket.data.userId}`);

    // This event route delegates validation and business work to the controller.
    socket.on("message:send", (payload, acknowledge) => {
      void chatSocketController.sendMessage(socket, payload, acknowledge);
    });

    // Typing updates are checked by the chat controller before they reach the other user.
    socket.on("typing", (payload, acknowledge) => {
      void chatSocketController.typing(socket, payload, acknowledge);
    });

    // The chat controller saves the read position before notifying the other participant.
    socket.on("conversation:read", (payload, acknowledge) => {
      void chatSocketController.conversationRead(socket, payload, acknowledge);
    });

    // A user can mark only their own notifications read through this event.
    socket.on("notification:read", (payload, acknowledge) => {
      void notificationSocketController.markRead(socket, payload, acknowledge);
    });
  });
}
