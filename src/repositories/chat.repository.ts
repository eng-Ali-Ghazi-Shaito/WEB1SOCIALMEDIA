// Prisma types keep every selected field checked against the installed database schema.
import { Prisma } from "@/generated/prisma/client";
// This is the shared database client, so requests reuse the configured PostgreSQL connection pool.
import { prisma } from "@/lib/prisma";
// Repository exceptions keep database failures out of the socket/controller layer.
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import {
  RepositoryException,
  UniqueConstraintException,
} from "@/util/exceptions/repositoryExceptions";
// This input is already validated and business-checked by the service before it reaches Prisma.
import type { CreateMessageInput } from "@/types/websockets";

// Selecting only these participant fields is enough for the service to confirm conversation ownership.
const conversationSelect = {
  id: true,
  userAId: true,
  userBId: true,
  //satisfies Prisma.ConversationSelect; only checks at compile time that selection matches prisma schema
} satisfies Prisma.ConversationSelect;

// Returning only message fields needed by chat avoids exposing unrelated database columns.
const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  clientMessageId: true,
  body: true,
  createdAt: true,
  conversation: { select: conversationSelect },
} satisfies Prisma.MessageSelect;

// This type is inferred from the exact selection above rather than duplicating its shape by hand.
export type StoredMessage = Prisma.MessageGetPayload<{
  select: typeof messageSelect;
}>;

// The repository owns the Prisma operations used by chat services.
export class ChatRepository {
  // A fake database can be passed in tests while production uses the shared Prisma client.
  constructor(private readonly db = prisma) {}

  // The service uses these IDs to check that both users belong to the conversation.
  async findConversationById(conversationId: string) {
    try {
      // Only return the fields needed for the access check.
      return await this.db.conversation.findUnique({
        where: { id: conversationId },
        select: conversationSelect,
      });
    } catch (error) {
      // Keep Prisma errors inside the repository layer.
      throw this.toRepositoryError(error);
    }
  }

  // This confirms that a client only marks a message it actually received in this conversation.
  async hasMessageAt(conversationId: string, createdAt: Date): Promise<boolean> {
    try {
      const message = await this.db.message.findFirst({
        where: { conversationId, createdAt },
        select: { id: true },
      });
      return message !== null;
    } catch (error) {
      throw this.toRepositoryError(error);
    }
  }

  // The database moves only this participant's read timestamp forward in one atomic update.
  async advanceReadAt(
    conversationId: string,
    userId: string,
    readAt: Date,
  ): Promise<Date | null> {
    try {
      const rows = await this.db.$queryRaw<Array<{ lastReadAt: Date }>>`
        UPDATE conversations
        SET
          user_a_last_read_at = CASE
            WHEN user_a_id = ${userId}::uuid
            THEN GREATEST(COALESCE(user_a_last_read_at, ${readAt}), ${readAt})
            ELSE user_a_last_read_at
          END,
          user_b_last_read_at = CASE
            WHEN user_b_id = ${userId}::uuid
            THEN GREATEST(COALESCE(user_b_last_read_at, ${readAt}), ${readAt})
            ELSE user_b_last_read_at
          END
        WHERE id = ${conversationId}::uuid
          AND (user_a_id = ${userId}::uuid OR user_b_id = ${userId}::uuid)
        RETURNING CASE
          WHEN user_a_id = ${userId}::uuid THEN user_a_last_read_at
          ELSE user_b_last_read_at
        END AS "lastReadAt"
      `;
      return rows[0]?.lastReadAt ?? null;
    } catch (error) {
      throw this.toRepositoryError(error);
    }
  }

  //the role of this function  is only to search to message saved in server and didnt recieve to the phone
  async findMessageByClientId(
    senderId: string,
    //unique id client creates for the message so server can recognize a duplicate send
    clientMessageId: string,
  ): Promise<StoredMessage | null> {
    try {
      // The database unique key makes this lookup deterministic for one sender and client ID.
      return await this.db.message.findUnique({
        //search a row in database where both the senderId and clientMessageId match
        where: { senderId_clientMessageId: { senderId, clientMessageId } },
        select: messageSelect,
      });
    } catch (error) {
      // Prisma details stay inside the repository and become a project exception.
      throw this.toRepositoryError(error);
    }
  }

  // This operation saves the conversation and message together so a first message cannot leave half a record behind.

  //saves and returns a message after creating it. 
  async createMessage(input: CreateMessageInput): Promise<StoredMessage | null> {
    try {
      // The transaction keeps conversation creation, message creation, and inbox ordering atomic.

      //$transaction either all process work or fail.
      return await this.db.$transaction(async (tx) => {
        // Existing conversations are looked up; a missing one is created only for a first message.
        //try to get conversation id 
        const conversation = input.conversationId
          ? await tx.conversation.findUnique({
              where: { id: input.conversationId },
              select: conversationSelect,
            })
            //if fail get it from useraID and userbID
          : await tx.conversation.upsert({
              where: {
                //means usera and userb must fit
                userAId_userBId: {
                  userAId: input.userAId,
                  userBId: input.userBId,
                },
              },
              create: {
                userAId: input.userAId,
                userBId: input.userBId,
              },
              update: {},
              select: conversationSelect,
            });

        // Returning null lets the service report a missing conversation without inventing an HTTP response here.
        if (!conversation) return null;

        // The event controller emits only after this transaction returns a saved message.
        const message = await tx.message.create({
          data: {
            conversationId: conversation.id,
            senderId: input.senderId,
            clientMessageId: input.clientMessageId,
            body: input.body,
          },
          select: messageSelect,
        });

        // GREATEST prevents concurrent or late updates from moving inbox order backwards.
        //update last message at to message time and GREATEST prevent time of message from going back 
        await tx.$executeRaw`
          UPDATE conversations
          SET last_message_at = GREATEST(last_message_at, ${message.createdAt})
          WHERE id = ${conversation.id}::uuid
        `;

        // The controller receives the saved record and can safely acknowledge and broadcast it.
        return message;
      });
    } catch (error) {
      // A unique-key collision is reported distinctly so the service can handle a simultaneous client retry.
      throw this.toRepositoryError(error);
    }
  }

  // This translation prevents Prisma-specific errors from leaking into higher layers.
  private toRepositoryError(error: unknown): RepositoryException {
    // Initialization failures mean PostgreSQL could not be reached when Prisma started the operation.
    if (error instanceof Prisma.PrismaClientInitializationError) {
      return new DatabaseConnectionException(error);
    }

    // P2002 means a database uniqueness rule rejected the write, such as a duplicate client message ID.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return new UniqueConstraintException("Message already exists", error);
    }

    // Unknown database failures are wrapped so the error handler can log details safely.
    return new RepositoryException("Chat database query failed", error);
  }
}

// Other layers import this singleton while tests can construct ChatRepository with a fake database.
export const chatRepository = new ChatRepository();
