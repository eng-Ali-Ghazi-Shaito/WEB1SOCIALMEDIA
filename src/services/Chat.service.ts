import { chatRepository, type ChatRepository, type StoredMessage } from "@/repositories/chat.repository";
import type {
  ConversationReadPayload,
  ConversationSeenPayload,
  MessageEventPayload,
  MessageSendPayload,
} from "@/types/websockets";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { ForbiddenException } from "@/util/exceptions/http/ForbiddenException";
import { NotFoundException } from "@/util/exceptions/http/NotFoundException";
import { UniqueConstraintException } from "@/util/exceptions/repositoryExceptions";

// The controller uses this flag to avoid broadcasting a retried message twice.
export interface SendMessageResult {
  //message sent over a socket
  message: MessageEventPayload;
  //if the message added to database
  created: boolean;
}

// The controller needs both the receipt and the other user's ID to send conversation:seen.
export interface MarkConversationReadResult {
  seen: ConversationSeenPayload;
  peerId: string;
}

// This service applies chat rules and delegates database work to the repository.
/*
The socket identifies Ali as the sender.
The client provides Maya’s ID, a unique client message ID, and the message body.
The service normalizes and sorts Ali’s and Maya’s IDs.
It rejects the request if Ali is messaging himself.
It checks whether this client message ID was already saved.
If an existing conversation ID was provided, it verifies that Ali and Maya belong to it.
The repository finds or creates the conversation and saves the message.
The service converts the saved record into a socket payload.
It returns { message, created: true }, so the controller knows this is a new message to broadcast.
 */
export class ChatService {
  // A fake repository can be passed in tests; the real repository is used by default.
  constructor(
    private readonly chats: Pick<
      ChatRepository,
      | "findConversationById"
      | "findMessageByClientId"
      | "createMessage"
      | "hasMessageAt"
      | "advanceReadAt"
    > = chatRepository,
  ) {}

  // The sender ID comes from the authenticated socket, not from the client's message data.

  //A user can’t message themselves.
  //A supplied conversation must belong to the sender and recipient.
 //Retrying a message must not create or broadcast a duplicate.
  //The message returned to the socket has a safe, JSON-friendly shape.
  async sendMessage(
    //senderID comes from the authenticated socket
    senderId: string,
    //message details
    payload: MessageSendPayload,
  ): Promise<SendMessageResult> {
    // Lowercase and sort the pair so both users always identify the same conversation.

    //senderid is usera and recipientid is user b
    const [userAId, userBId] = [senderId.toLowerCase(), payload.recipientId.toLowerCase()].sort();

    // A one-to-one chat must have two different users.
    if (userAId === userBId) {
      throw new BadRequestException("You cannot send a message to yourself");
    }

    // Look for an earlier save in case the sender is retrying after a lost acknowledgement.

    //check if message saved and connection lost so the phone didnt recieve it so send it directly 
    const existingMessage = await this.chats.findMessageByClientId(
      senderId,
      payload.clientMessageId,
    );
    //if found then return it 
    if (existingMessage) {
      // Return the saved message only when the retry refers to the same conversation.
      return this.returnExistingMessage(existingMessage, payload, userAId, userBId);
    }

    // Check conversation membership before saving into a conversation supplied by the client.

    //if no then they chat for first time no conservation id then we need to check usera and userb 
    if (payload.conversationId) {
      const conversation = await this.chats.findConversationById(payload.conversationId);
      if (!conversation) {
        throw new NotFoundException("Conversation not found");
      }
      if (conversation.userAId !== userAId || conversation.userBId !== userBId) {
        throw new ForbiddenException("You are not a participant in this conversation");
      }
    }
//save the message 
    try {
      // The repository saves the message and, for a first message, creates its conversation atomically.
      const savedMessage = await this.chats.createMessage({
        senderId,
        userAId,
        userBId,
        conversationId: payload.conversationId,
        clientMessageId: payload.clientMessageId,
        body: payload.body,
      });

      // A conversation may have been deleted after the membership check.
      if (!savedMessage) {
        throw new NotFoundException("Conversation not found");
      }

      // The controller broadcasts only messages marked as newly created.

      //toEventMessage converts the database record into the format used for socket events
      return { message: this.toEventMessage(savedMessage), created: true };
    } catch (error) {
      // If two retries arrive together, the unique database key lets only one save the message.

      //Handling two retries arriving at nearly the same time so if other than it throw error else bring the message from the db
      if (!(error instanceof UniqueConstraintException)) {
        throw error;
      }

      // The other request may have saved it already, so load and return that copy.
      const messageSavedByOtherRetry = await this.chats.findMessageByClientId(
        senderId,
        payload.clientMessageId,
      );
      if (!messageSavedByOtherRetry) {
        throw error;
      }

      return this.returnExistingMessage(
        messageSavedByOtherRetry,
        payload,
        userAId,
        userBId,
      );
    }
  }

  // This method returns the other participant only after confirming the caller belongs to the conversation.
  async getConversationPeer(userId: string, conversationId: string): Promise<string> {
    const conversation = await this.chats.findConversationById(conversationId);
    if (!conversation) {
      throw new NotFoundException("Conversation not found");
    }

    if (conversation.userAId.toLowerCase() === userId.toLowerCase()) {
      return conversation.userBId;
    }
    if (conversation.userBId.toLowerCase() === userId.toLowerCase()) {
      return conversation.userAId;
    }

    throw new ForbiddenException("You are not a participant in this conversation");
  }

  // The read position uses the last message shown on screen, never the current server time.
  async markConversationRead(
    userId: string,
    payload: ConversationReadPayload,
  ): Promise<MarkConversationReadResult> {
    const peerId = await this.getConversationPeer(userId, payload.conversationId);
    const displayedMessageAt = new Date(payload.lastMessageCreatedAt);

    // A client cannot mark a timestamp that does not belong to a saved message in this conversation.
    if (!(await this.chats.hasMessageAt(payload.conversationId, displayedMessageAt))) {
      throw new NotFoundException("Displayed message not found in this conversation");
    }

    const lastReadAt = await this.chats.advanceReadAt(
      payload.conversationId,
      userId,
      displayedMessageAt,
    );
    if (!lastReadAt) {
      throw new NotFoundException("Conversation not found");
    }

    return {
      peerId,
      seen: {
        conversationId: payload.conversationId,
        userId,
        lastReadAt: lastReadAt.toISOString(),
      },
    };
  }

  // This helper checks retries and converts the database record into a safe socket payload.
  private returnExistingMessage(
    message: StoredMessage,
    payload: MessageSendPayload,
    userAId: string,
    userBId: string,
  ): SendMessageResult {
    // A message ID cannot be reused for another pair or another conversation.

    //checking if the saved message belongs to correct conversation and users 
    if (
      message.conversation.userAId !== userAId ||
      message.conversation.userBId !== userBId ||
      (payload.conversationId &&
        message.conversationId.toLowerCase() !== payload.conversationId.toLowerCase())
    ) {
      throw new BadRequestException(
        "This client message ID was already used in another conversation",
      );
    }

    // Mark it as existing so the controller acknowledges it without broadcasting a duplicate.
    return { message: this.toEventMessage(message), created: false };
  }

  // Convert the database date to a string because socket payloads are sent as JSON.
  private toEventMessage(message: StoredMessage): MessageEventPayload {
    return {
      id: message.id,
      conversationId: message.conversationId,
      senderId: message.senderId,
      clientMessageId: message.clientMessageId,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    };
  }
}

// Other layers share one service instance; tests can create their own with a fake repository.
export const chatService = new ChatService();
