import type { Server as SocketIOServer, Socket as SocketIOClient } from "socket.io";

// The authenticated identity lives on the socket so event handlers never trust a client-supplied sender ID.
export interface SocketData {
  userId: string; // The ID comes from the verified login cookie, not from an event payload.
  tokenExpiresAt: number; // The socket closes when this verified JWT expires.
}

// Acknowledgements give clients one consistent success-or-error response for events they send.
export type SocketAck<T> =
  | { ok: true; data: T } // Success includes the result so the sender can update its UI immediately.
  | { ok: false; error: { code: string; message: string } }; // Failure avoids throwing across the socket boundary.

// This is the client input for sending one message to another user.
export interface MessageSendPayload {
  recipientId: string; // The service compares this recipient with the conversation participants.
  conversationId?: string; // Omitted only when the pair is starting its first conversation.
  clientMessageId: string; // A stable UUID lets the server recognize a retried send.
  body: string; // The validation schema enforces the database length and null-character rules.
}

// This is the safe message shape returned by the server after persistence.
export interface MessageEventPayload {
  id: string; // Database-generated message ID.
  conversationId: string; // Lets the receiving client place the message in the right chat.
  senderId: string; // Taken from the authenticated socket identity.
  clientMessageId: string; // Lets the sender match the acknowledgement to its optimistic message.
  body: string; // The saved message text.
  createdAt: string; // ISO timestamp keeps the wire format JSON-friendly.
}

// This is the database input the chat service passes to the repository after applying business rules.
export interface CreateMessageInput {
  senderId: string; // Derived from socket.data.userId rather than trusted from the client.
  userAId: string; // The service sorts both UUIDs before supplying the pair.
  userBId: string; // Stable ordering makes the database's unique pair constraint reliable.
  conversationId?: string; // An existing conversation is checked by the service before saving.
  clientMessageId: string; // Used with senderId to enforce idempotent retries.
  body: string; // Already validated before the service calls the repository.
}

// This is what the client sends when the user starts or stops typing.
export interface TypingPayload {
  conversationId: string; // The service uses this ID to authorize the conversation.
  isTyping: boolean; // False tells the other participant that typing stopped.
}

// The server adds the authenticated user's ID before sending a typing update to the peer.
export interface TypingEventPayload extends TypingPayload {
  userId: string; // Comes from the verified socket identity.
}

// The client reports the timestamp of the last message it actually displayed.
export interface ConversationReadPayload {
  conversationId: string; // Identifies which conversation was viewed.
  lastMessageCreatedAt: string; // Prevents marking messages newer than the displayed message as read.
}

// This event tells the other participant how far the authenticated user has read.
export interface ConversationSeenPayload {
  conversationId: string; // Identifies the conversation whose read position moved.
  userId: string; // Identifies which participant read the messages.
  lastReadAt: string; // Uses the displayed message's creation time, not the current time.
}

// The client asks to mark notifications through this timestamp as read.
export interface NotificationReadPayload {
  createdAt: string; // A cutoff lets the client mark only notifications it has displayed.
}

// This is the limited notification shape sent to the recipient's active sockets.
export interface NotificationEventPayload {
  id: string; // Database notification ID.
  type: "FOLLOW" | "LIKE"; // Matches the notification types currently defined in the schema.
  createdAt: string; // ISO timestamp keeps the payload serializable.
  actor: { id: string; username: string; avatarUrl: string | null }; // Only public actor fields are sent.
  post: { id: string; imageUrl: string } | null; // Like notifications include a post; follows do not.
}

// These are the events the browser is allowed to send to this server.
export interface ClientToServerEvents {
  "message:send": (
    payload: MessageSendPayload, // Carries the requested message details.
    acknowledge: (result: SocketAck<MessageEventPayload>) => void, // Confirms save or returns a safe error.
  ) => void;
  typing: (
    payload: TypingPayload, // Carries the conversation and typing state.
    acknowledge: (result: SocketAck<null>) => void, // Confirms that the state update was accepted.
  ) => void;
  "conversation:read": (
    payload: ConversationReadPayload, // Carries the last message the client displayed.
    acknowledge: (result: SocketAck<ConversationSeenPayload>) => void, // Confirms the saved read position.
  ) => void;
  "notification:read": (
    payload: NotificationReadPayload, // Carries the timestamp cutoff for marking notifications read.
    acknowledge: (result: SocketAck<{ readThrough: string }>) => void, // Returns the cutoff applied by the server.
  ) => void;
}

// These are the events the server can send to connected clients.
export interface ServerToClientEvents {
  "message:new": (payload: MessageEventPayload) => void; // Delivers a message only after it has been saved.
  typing: (payload: TypingEventPayload) => void; // Delivers the peer's typing state.
  "conversation:seen": (payload: ConversationSeenPayload) => void; // Delivers the peer's read position.
  "notification:new": (payload: NotificationEventPayload) => void; // Delivers a newly saved notification.
}

// This map is reserved for events exchanged between multiple Socket.IO server instances.
export type InterServerEvents = Record<string, (...args: never[]) => void>;

// These aliases keep Socket.IO's event and authenticated-user types consistent across files.
export type WebSocketServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

// A connected socket has the same event contracts and verified user data as the server.
export type WebSocketClient = SocketIOClient<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
