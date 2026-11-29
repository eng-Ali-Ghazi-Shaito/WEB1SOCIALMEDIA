import { chatSocketController } from "@/controllers/chat.socket.controller";
import { notificationSocketController } from "@/controllers/notification.socket.controller";
import type { WebSocketServer } from "@/types/websockets";

// Socket.IO events use this file as their route layer; they do not use a REST route.ts file.
export function registerSocketRoutes(io: WebSocketServer): void {
  // This callback runs only after the socket's cookie has been verified and after the client connects. 
  io.on("connection", (socket) => {
    // An open socket must not outlive the access token used to authenticate it.

    /*

    tokenExpiresAt is the token’s expiry time, stored in seconds.
    * 1000 converts seconds to milliseconds.
    Date.now() gets the current time in milliseconds.
    The subtraction calculates how long the socket can stay connected.
    setTimeout waits that long, then disconnects the socket.
    Math.max(0, ...) prevents using a negative delay if the token has already expired.
    
     
    */
    const expiryTimer = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.tokenExpiresAt * 1000 - Date.now()),
    );
    //tells nodejs that before expirytime end and user closes the site it should stop run
    expiryTimer.unref();
    socket.once("disconnect", () => clearTimeout(expiryTimer));

    // This private room lets future user-wide events reach all of this user's devices.

    //void means ignore promise returned 
    void socket.join(`user:${socket.data.userId}`);

    // This event route delegates validation and business work to the controller.

    //socket.on means when this socket recieves an event with this name call this handler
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
