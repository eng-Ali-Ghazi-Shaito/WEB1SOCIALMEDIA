"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useDemo } from "@/components/demo-provider";
import { apiRequest } from "@/lib/api-client";
import { timeLabel } from "@/lib/social-mappers";
import { requireSocket, socketResult } from "@/lib/socket-client";
import { SOCKET_ACK_TIMEOUT_MS, TYPING_STOP_DELAY_MS } from "@/lib/ui-constants";
import type { UserProfile } from "@/types/user.types";
import type { ConversationMessagesPage } from "@/types/conversation.types";
import type { MessageEventPayload, MessageSendPayload, TypingEventPayload, ConversationSeenPayload } from "@/types/websockets";

export function useChatThread(username: string) {
  const { me, socket, connected, messages, setConversationMessages, appendMessage, markConversationRead, markMessagesSeen, reloadConversations } = useDemo();
  const [contact, setContact] = useState<UserProfile | null>(null);
  const [conversation, setConversation] = useState<string | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const pendingSend = useRef<MessageSendPayload | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peerTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readThrough = useRef("");
  const thread = messages[username] ?? [];
  const fail = useCallback((failure: unknown) => setError(failure instanceof Error ? failure.message : "Chat request failed."), []);
  const mapMessage = useCallback((message: MessageEventPayload) => ({
    id: message.id, senderUsername: message.senderId === me?.id ? me.username : username,
    body: message.body, createdAt: message.createdAt, timeLabel: timeLabel(message.createdAt), seen: false,
  }), [me, username]);

  useEffect(() => {
    let active = true;
    void apiRequest<UserProfile>(`/api/users/${encodeURIComponent(username)}`).then((profile) => {
      if (active) { setContact(profile); setConversation(profile.conversationId); }
    }).catch((failure: unknown) => { if (active) fail(failure); });
    return () => { active = false; };
  }, [username, fail]);

  const loadHistory = useCallback(async (id: string, nextCursor?: string) => {
    setLoading(true);
    try {
      const page = await apiRequest<ConversationMessagesPage>(`/api/conversations/${id}/messages${nextCursor ? `?cursor=${encodeURIComponent(nextCursor)}` : ""}`);
      setConversationMessages(username, page.messages.map(mapMessage));
      setCursor(page.nextCursor); setError("");
    } catch (failure) { fail(failure); }
    finally { setLoading(false); }
  }, [username, mapMessage, setConversationMessages, fail]);

  useEffect(() => {
    if (!conversation) return;
    const timer = window.setTimeout(() => { void loadHistory(conversation); }, 0);
    return () => window.clearTimeout(timer);
  }, [conversation, connected, loadHistory]);

  useEffect(() => {
    if (!socket || !contact) return;
    const onMessage = (message: MessageEventPayload) => {
      if (message.conversationId !== conversation && message.senderId !== contact.id) return;
      appendMessage(username, mapMessage(message));
      setConversation(message.conversationId); setTyping(false);
    };
    const onTyping = (event: TypingEventPayload) => {
      if (event.conversationId !== conversation || event.userId !== contact.id) return;
      if (peerTypingTimer.current) clearTimeout(peerTypingTimer.current);
      setTyping(event.isTyping);
      if (event.isTyping) peerTypingTimer.current = setTimeout(() => setTyping(false), TYPING_STOP_DELAY_MS);
    };
    const onSeen = (event: ConversationSeenPayload) => {
      if (event.conversationId === conversation && event.userId === contact.id) markMessagesSeen(username, event.lastReadAt);
    };
    socket.on("message:new", onMessage); socket.on("typing", onTyping); socket.on("conversation:seen", onSeen);
    return () => { socket.off("message:new", onMessage); socket.off("typing", onTyping); socket.off("conversation:seen", onSeen); };
  }, [socket, contact, conversation, username, appendMessage, mapMessage, markMessagesSeen]);

  const latestDisplayed = thread.at(-1)?.createdAt;
  useEffect(() => {
    if (!socket || !connected || !conversation || !latestDisplayed) return;
    const mark = async () => {
      if (document.visibilityState !== "visible" || readThrough.current >= latestDisplayed) return;
      readThrough.current = latestDisplayed;
      try {
        socketResult(await socket.timeout(SOCKET_ACK_TIMEOUT_MS).emitWithAck("conversation:read", { conversationId: conversation, lastMessageCreatedAt: latestDisplayed }));
        markConversationRead(conversation);
      } catch (failure) { readThrough.current = ""; fail(failure); }
    };
    const displayed = () => { void mark(); };
    const timer = window.setTimeout(displayed, 0);
    document.addEventListener("visibilitychange", displayed);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", displayed); };
  }, [socket, connected, conversation, latestDisplayed, markConversationRead, fail]);

  const send = async (body: string) => {
    if (!contact || !me) throw new Error("Wait for the conversation to load.");
    const active = requireSocket(socket);
    // Retrying an unacknowledged send must reuse its UUID to avoid saving it twice.
    if (!pendingSend.current || pendingSend.current.body !== body) {
      pendingSend.current = { recipientId: contact.id, ...(conversation ? { conversationId: conversation } : {}), clientMessageId: crypto.randomUUID(), body };
    }
    const saved = socketResult<MessageEventPayload>(await active.timeout(SOCKET_ACK_TIMEOUT_MS).emitWithAck("message:send", pendingSend.current));
    pendingSend.current = null;
    setConversation(saved.conversationId); appendMessage(username, mapMessage(saved));
    await reloadConversations();
  };

  const reportTyping = (isTyping: boolean) => {
    if (!conversation || !socket?.connected) return;
    if (typingTimer.current) clearTimeout(typingTimer.current);
    const report = (value: boolean) => {
      void socket.timeout(SOCKET_ACK_TIMEOUT_MS).emitWithAck("typing", { conversationId: conversation, isTyping: value }).then(socketResult).catch(fail);
    };
    report(isTyping);
    if (isTyping) typingTimer.current = setTimeout(() => report(false), TYPING_STOP_DELAY_MS);
  };
  useEffect(() => () => {
    if (typingTimer.current) clearTimeout(typingTimer.current);
    if (peerTypingTimer.current) clearTimeout(peerTypingTimer.current);
  }, []);
  const loadOlder = () => { if (conversation && cursor && !loading) void loadHistory(conversation, cursor); };
  return { contact, thread, typing, connected, error, loading, cursor, send, reportTyping, loadOlder };
}
