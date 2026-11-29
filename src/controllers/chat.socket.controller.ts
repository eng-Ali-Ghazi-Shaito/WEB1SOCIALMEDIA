import { chatService, type ChatService, type SendMessageResult } from "@/services/Chat.service";
import { sendInvalidPayload, getSocketAcknowledgement, sendSocketError } from "@/controllers/socket-ack";
import { messageSendSchema, typingSchema, conversationReadSchema } from "@/validations/socket.schema";
import type {
  ConversationSeenPayload,
  MessageEventPayload,
  TypingEventPayload,
  WebSocketClient,
} from "@/types/websockets";
import { logger } from "@/util/logger";

// This controller handles the message event and keeps service rules out of the socket route.
export class ChatSocketController {
  // A fake service can be passed in tests while the app uses the shared service.
  constructor(
    private readonly chat: Pick<
      ChatService,
      "sendMessage" | "getConversationPeer" | "markConversationRead"
    > = chatService,
  ) {}

  // Arrow syntax keeps this controller method bound when the route passes it as a callback.
  sendMessage = async (
    socket: WebSocketClient,
    rawPayload: unknown,
    rawAcknowledgement: unknown,
  ): Promise<void> => {
    const acknowledge = getSocketAcknowledgement<MessageEventPayload>(rawAcknowledgement);
    if (!acknowledge) {
      logger.warn("Socket message event arrived without an acknowledgement callback");
      return;
    }

    // Runtime validation is still needed because network data is never trusted from TypeScript types.
    const parsed = messageSendSchema.safeParse(rawPayload);
    if (!parsed.success) {
      sendInvalidPayload(acknowledge);
      return;
    }

    let result: SendMessageResult;
    try {
      // The verified socket identity supplies the sender; the client cannot choose who sent the message.
      result = await this.chat.sendMessage(socket.data.userId, parsed.data);
    } catch (error) {
      sendSocketError(acknowledge, error, "message:send");
      return;
    }

    // Only newly saved messages are broadcast, so a retry does not notify the recipient twice.
    if (result.created) {
      try {
        socket
          .to([
            `user:${socket.data.userId}`,
            `user:${parsed.data.recipientId.toLowerCase()}`,
          ])
          .emit("message:new", result.message);
      } catch (error) {
        // The message remains saved even if a live broadcast fails; clients can load it from history.
        logger.error("Saved message could not be broadcast", error);
      }
    }

    // The sender gets the saved result after the database work has completed.
    acknowledge({ ok: true, data: result.message });
  };

  // A typing event is sent only to the other verified participant in the conversation.
  typing = async (
    socket: WebSocketClient,
    rawPayload: unknown,
    rawAcknowledgement: unknown,
  ): Promise<void> => {
    const acknowledge = getSocketAcknowledgement<null>(rawAcknowledgement);
    if (!acknowledge) {
      logger.warn("Socket typing event arrived without an acknowledgement callback");
      return;
    }

    const parsed = typingSchema.safeParse(rawPayload);
    if (!parsed.success) {
      sendInvalidPayload(acknowledge);
      return;
    }

    try {
      const peerId = await this.chat.getConversationPeer(
        socket.data.userId,
        parsed.data.conversationId,
      );
      const event: TypingEventPayload = {
        ...parsed.data,
        userId: socket.data.userId,
      };
      socket.to(`user:${peerId}`).emit("typing", event);
      acknowledge({ ok: true, data: null });
    } catch (error) {
      sendSocketError(acknowledge, error, "typing");
    }
  };

  // A read event is saved before the other participant receives conversation:seen.
  conversationRead = async (
    socket: WebSocketClient,
    rawPayload: unknown,
    rawAcknowledgement: unknown,
  ): Promise<void> => {
    const acknowledge = getSocketAcknowledgement<ConversationSeenPayload>(rawAcknowledgement);
    if (!acknowledge) {
      logger.warn("Socket conversation:read event arrived without an acknowledgement callback");
      return;
    }

    const parsed = conversationReadSchema.safeParse(rawPayload);
    if (!parsed.success) {
      sendInvalidPayload(acknowledge);
      return;
    }

    try {
      const result = await this.chat.markConversationRead(socket.data.userId, parsed.data);
      socket.to(`user:${result.peerId}`).emit("conversation:seen", result.seen);
      acknowledge({ ok: true, data: result.seen });
    } catch (error) {
      sendSocketError(acknowledge, error, "conversation:read");
    }
  };
}

// Other layers share one controller while tests can create their own with a fake service.
export const chatSocketController = new ChatSocketController();
