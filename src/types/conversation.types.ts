import type { z } from "zod";

import type { conversationQuerySchema } from "@/validations/conversation.schema";

import type { MessageEventPayload } from "./websockets";

export type ConversationQuery = z.infer<typeof conversationQuerySchema>;
export type ConversationCursor = NonNullable<ConversationQuery["cursor"]>;

export interface ConversationSummary {
  id: string;
  otherUser: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string | null;
  };
  lastMessage: {
    id: string;
    senderId: string;
    body: string;
    createdAt: string;
  } | null;
  lastMessageAt: string;
  unread: boolean;
}

export interface ConversationMessagesRouteContext {
  params: Promise<{ id: string }>;
}

export interface ConversationMessagesPage {
  messages: MessageEventPayload[];
  nextCursor: string | null;
}

export interface ConversationPage {
  conversations: ConversationSummary[];
  nextCursor: string | null;
}
