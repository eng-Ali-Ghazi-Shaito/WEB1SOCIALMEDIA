# WebSocket Feature: Interview Guide

This guide explains the design and event flow at a high level. Use the file and function names to find the implementation when you want details; you do not need to memorize every line.

## The short explanation

> We use Socket.IO for updates that should reach users immediately, such as chat messages, typing status, read receipts, and notifications. The custom Node HTTP server hosts both Next.js and Socket.IO. A connecting socket is authenticated from the existing access-token cookie. After that, event routes pass client events to controllers, controllers validate them and call services, services enforce business rules through repositories, and repositories save or read database data. The server emits updates only to the relevant user's private room.

## The architecture

```text
Browser / Postman
       │  connect with cookie; send or receive named events
       ▼
server.ts → src/socket/index.ts → src/socket/routes.ts
                                      │
                                      ▼
                         socket controller → service → repository → database
                                      │
                                      └── acknowledgement or event to a user room
```

Socket events use `src/socket/routes.ts` as their route layer. They do not create REST endpoints. The event payload contracts live in `src/types/websockets.ts`, and runtime validation lives in `src/validations/socket.schema.ts`.

## How a socket connects

1. `server.ts` creates one long-lived HTTP server and calls `attachSocketServer(httpServer)`. Next.js and Socket.IO therefore share the server and port.
2. `attachSocketServer` in `src/socket/index.ts` creates Socket.IO and allows the configured app origin.
3. Its Socket.IO middleware reads the `access_token` cookie and verifies the JWT with `authenticationService.verifyToken`. Missing, invalid, or expired-without-expiry tokens are rejected.
4. The verified `userId` and token expiration are stored in `socket.data`. Event handlers use this identity instead of trusting a sender ID supplied by the client.
5. `registerSocketRoutes` in `src/socket/routes.ts` disconnects the socket when that token expires and joins it to `user:<userId>`.

**Why rooms?** A user's phone, laptop, and other active sessions can all join the same private room. Sending to `user:<id>` can update those sessions together.

## Event directions

| Event | Direction | What it does |
|---|---|---|
| `message:send` | Client → server | Ask to save a chat message; the client receives an acknowledgement. |
| `message:new` | Server → clients | Deliver a newly saved message to the sender's other sessions and the recipient's sessions. |
| `typing` | Both directions | Client reports typing; server relays the state to the other participant. |
| `conversation:read` | Client → server | Save the timestamp of the last displayed message. |
| `conversation:seen` | Server → other participant | Tell the peer the saved read position. |
| `notification:new` | Server → recipient | Deliver a new notification to the recipient's active sessions. |
| `notification:read` | Client → server | Mark the recipient's notifications read through a timestamp. The client gets an acknowledgement. |

The types in `src/types/websockets.ts` define which side can send each event and the payload shape. TypeScript helps our code use those shapes consistently; Zod still validates incoming network data at runtime.

## Message flow: `message:send`

1. The client sends `recipientId`, `body`, a unique `clientMessageId`, and an optional `conversationId`.
2. `registerSocketRoutes` forwards the event to `ChatSocketController.sendMessage` in `src/controllers/chat.socket.controller.ts`.
3. The controller validates the payload and takes `senderId` from the authenticated `socket.data.userId`.
4. `ChatService.sendMessage` in `src/services/Chat.service.ts` checks the participants and handles retries. If this is the first message, the users' IDs are sorted into a stable pair.
5. `ChatRepository.createMessage` in `src/repositories/chat.repository.ts` saves a first conversation and its message in one transaction, then advances the conversation's last-message time.
6. After the save, the controller acknowledges the sender and emits `message:new` to the sender's other sessions and the recipient's sessions.

**If the acknowledgement is lost:** the client retries with the same `clientMessageId`. The service looks up that sender and ID with `ChatRepository.findMessageByClientId`. It returns the saved message instead of creating a duplicate. The controller does not broadcast a duplicate `message:new` event.

**Interview phrase:** “The database save is the source of truth. We acknowledge and broadcast the saved message, and use a client-generated ID to make retries safe.”

## Typing flow: `typing`

1. The client sends `conversationId` and `isTyping` (`true` or `false`).
2. `ChatSocketController.typing` validates the payload and calls `ChatService.getConversationPeer`.
3. The service checks that the authenticated user belongs to that conversation.
4. The controller emits `typing` to the peer's user room and acknowledges the sender.

Typing is temporary UI state, so this handler does not save it in the database.

## Read receipt flow: `conversation:read` → `conversation:seen`

1. The client sends the conversation ID and the `createdAt` timestamp of the last message it actually displayed.
2. `ChatSocketController.conversationRead` validates the payload and calls `ChatService.markConversationRead`.
3. The service checks membership and confirms that timestamp belongs to a message in that conversation.
4. `ChatRepository.advanceReadAt` updates the authenticated user's read timestamp atomically. It only moves forward, so an older or concurrent update cannot move it backwards.
5. The controller sends `conversation:seen` to the peer and acknowledges the client.

**Why use the displayed message time?** Using the server's current time could mark messages as read that the user's screen never showed.

## Notification flow

### New notification: `notification:new`

`SocketPublisher.notificationNew` in `src/socket/publisher.ts` sends a safe notification payload to `user:<recipientId>`. `attachSocketServer` attaches the publisher to the live Socket.IO server during startup.

**Integration status:** the publisher is ready, but no notification creation API currently calls it. The API/service that saves a notification should call `socketPublisher.notificationNew(...)` after the database save succeeds. Saving first prevents a live event from describing a notification that was never stored.

### Mark notifications read: `notification:read`

1. The client sends a `createdAt` cutoff.
2. `NotificationSocketController.markRead` validates the cutoff and takes the recipient ID from the authenticated socket.
3. `NotificationService.markReadThrough` caps a future cutoff at the current time.
4. `NotificationRepository.markReadThrough` updates only that user's unread notifications at or before the cutoff.
5. The server acknowledges the applied cutoff. There is currently no separate server event named `notification:read`.

## Acknowledgements and errors

An acknowledgement is a callback supplied with a client event. It tells the sender whether that request succeeded, without needing a second event just to return the result.

The shared `SocketAck` type in `src/types/websockets.ts` has two shapes:

```ts
{ ok: true, data: ... }
{ ok: false, error: { code: ..., message: ... } }
```

`src/controllers/socket-ack.ts` checks the callback and converts expected project errors into a safe error acknowledgement. Controllers log unexpected failures rather than exposing internal details to the client.

## Likely interview questions

**Why Socket.IO instead of polling?**

Polling repeatedly asks the server whether anything changed. A socket keeps a connection open, so the server can send an update as soon as it is ready. Socket.IO also gives this project named events, acknowledgements, and rooms.

**Why do we need both an HTTP server and Socket.IO?**

The HTTP server accepts network connections. Next.js handles normal web/API requests on it, and Socket.IO attaches to it to manage realtime connections and events. See `server.ts` and `attachSocketServer` in `src/socket/index.ts`.

**How do you know who sent an event?**

The connection middleware verifies the access-token cookie and stores the user's ID in `socket.data`. Controllers use that ID. They do not accept `senderId` from the message payload.

**What happens if the recipient is offline?**

The message has already been saved in the database. The offline client can load it from conversation history when it reconnects. Socket delivery is the immediate update; the database is the durable copy.

**How do you prevent duplicate messages?**

The client reuses `clientMessageId` when retrying. The database enforces uniqueness for a sender and that ID, and the service returns the already saved message for a valid retry.

**Why separate route, controller, service, and repository?**

Each layer has one job: event routing, input handling, business rules, and database access. This keeps database details out of controllers and lets services be tested with fake repositories.

**Does `notification:new` work as soon as a notification is saved?**

The socket publisher can emit it, but the notification-creation code must call `socketPublisher.notificationNew` after saving. The current repository has the publisher ready; the call site still needs to be added to the API/service that creates notifications.

## File map

| Concern | Main implementation |
|---|---|
| Shared HTTP and Socket.IO server | `server.ts` |
| Cookie, origin, and JWT connection checks | `src/socket/index.ts` — `attachSocketServer`, `readAccessToken` |
| Connection lifecycle and incoming event routes | `src/socket/routes.ts` — `registerSocketRoutes` |
| Event names and payload types | `src/types/websockets.ts` |
| Runtime payload checks | `src/validations/socket.schema.ts` |
| Chat event handling and broadcasts | `src/controllers/chat.socket.controller.ts` — `sendMessage`, `typing`, `conversationRead` |
| Notification event handling | `src/controllers/notification.socket.controller.ts` — `markRead` |
| Shared acknowledgement and error shape | `src/controllers/socket-ack.ts` |
| Chat rules and retry handling | `src/services/Chat.service.ts` — `sendMessage`, `getConversationPeer`, `markConversationRead` |
| Chat database work | `src/repositories/chat.repository.ts` — `createMessage`, `findMessageByClientId`, `advanceReadAt` |
| Notification read rules and database update | `src/services/Notification.service.ts`, `src/repositories/notification.repository.ts` |
| Send `notification:new` from another service | `src/socket/publisher.ts` — `SocketPublisher.notificationNew` |
| Manual Socket.IO connection guide | `docs/socketio-postman.md` |

## Official Socket.IO references

- [Server API](https://socket.io/docs/v4/server-api/)
- [Middlewares](https://socket.io/docs/v4/middlewares/)
- [Rooms](https://socket.io/docs/v4/rooms/)
- [Emitting events](https://socket.io/docs/v4/emitting-events/)
