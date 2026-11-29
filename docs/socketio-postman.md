# Test Socket.IO with Postman

Use a **Socket.IO** request in Postman, not a plain WebSocket request. Postman supports Socket.IO requests, event listeners, arguments, and acknowledgements. It does not support Socket.IO long-polling, so the request must connect with WebSocket transport. See the [Postman Socket.IO request guide](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/create-a-socketio-request) and [event guide](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/listen-to-socketio-events).

## Connect

1. Start the app with `npm run dev` and make sure the development database is running.
2. In Postman, sign in through `POST http://localhost:3000/api/auth/login` using a seed account.
3. Copy that user's `access_token` cookie from Postman's cookie manager.
4. Create **New → Socket.IO** and use `ws://localhost:3000`.
5. Before connecting, add these headers:

   ```text
   Cookie: access_token=<the cookie value>
   Origin: http://localhost:3000
   ```

6. In Settings, choose a Socket.IO v4 client, then click **Connect**. Postman uses WebSocket because it does not support Socket.IO long-polling.
7. To see server events, open **Events**, add the event name, and click **Listen**.

Make a second Socket.IO request and sign in as another seed user when you need to see events delivered to the other participant.

## Send a message

On the first request, send event `message:send` with an acknowledgement and this argument:

```json
{
  "recipientId": "<other user's UUID>",
  "clientMessageId": "<new UUID for this message>",
  "body": "Hello from Postman"
}
```

Leave out `conversationId` for a first message. Listen for `message:new` on both requests. The sender should also receive an acknowledgement containing the saved message.

For a retry check, send the same payload again with the same `clientMessageId`. The acknowledgement should return the saved message; the recipient should not get a second `message:new` event.

## Try typing and read receipts

Send `typing` with:

```json
{
  "conversationId": "<conversation UUID>",
  "isTyping": true
}
```

Listen for `typing` on the other user's request. Send it again with `isTyping` set to `false` to stop the indicator.

Send `conversation:read` with the conversation ID and the exact `createdAt` value of a message the user displayed:

```json
{
  "conversationId": "<conversation UUID>",
  "lastMessageCreatedAt": "<message createdAt timestamp>"
}
```

The reader gets an acknowledgement. The other user should receive `conversation:seen` with the saved read timestamp.

## Try notification read and new notification

Send `notification:read` with the `createdAt` cutoff of the latest notification the user displayed:

```json
{
  "createdAt": "<notification createdAt timestamp>"
}
```

The acknowledgement returns `readThrough`. `notification:new` is server-only: listen for it, then trigger a follow or like API that creates a notification. The API service must call `socketPublisher.notificationNew(recipientId, notificationPayload)` after saving it.

Postman needs a real login cookie, a running app, and a working database. A successful connection alone does not confirm each event; send the event and check its acknowledgement and, where applicable, the other user's listener.
