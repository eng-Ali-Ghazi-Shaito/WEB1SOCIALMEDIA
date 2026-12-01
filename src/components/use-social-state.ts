"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApiPage } from "@/components/use-api-page";
import { useSocialSocket } from "@/components/use-social-socket";
import { ApiError, apiRequest } from "@/lib/api-client";
import { feedItems, notificationItems, conversationItems } from "@/lib/social-mappers";
import { requireSocket, socketResult } from "@/lib/socket-client";
import { SOCKET_ACK_TIMEOUT_MS } from "@/lib/ui-constants";
import type { MyAccount } from "@/types/user.types";
import type { DemoMessage } from "@/data/demo-content";

export function useSocialState() {
  const [me, setMe] = useState<MyAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [accountError, setAccountError] = useState("");
  const [messages, setMessages] = useState<Record<string, DemoMessage[]>>({});
  const feedPage = useApiPage("/api/feed", feedItems);
  const notificationPage = useApiPage("/api/notifications", notificationItems);
  const conversationPage = useApiPage("/api/conversations", conversationItems);
  const { reload: reloadFeed, reset: resetFeed, setItems: setPosts } = feedPage;
  const { reload: reloadNotifications, reset: resetNotifications, setItems: setNotifications } = notificationPage;
  const { reload: reloadConversations, reset: resetConversations, setItems: setConversations } = conversationPage;
  const identity = useRef<string | null>(null);
  const authGeneration = useRef(0);
  const connection = useSocialSocket(me?.id);
  const socket = connection?.socket ?? null;
  const connected = connection?.connected ?? false;

  const clear = useCallback(() => {
    identity.current = null;
    setMe(null); setMessages({});
    resetFeed(); resetNotifications(); resetConversations();
  }, [resetFeed, resetNotifications, resetConversations]);

  const refresh = useCallback(async () => {
    const request = ++authGeneration.current;
    setLoading(true); setAccountError("");
    try {
      const account = await apiRequest<MyAccount>("/api/users/me");
      if (request !== authGeneration.current) return;
      if (identity.current !== account.id) clear();
      identity.current = account.id;
      setMe(account);
      await Promise.all([reloadFeed(), reloadNotifications(), reloadConversations()]);
    } catch (error) {
      if (request !== authGeneration.current) return;
      if (error instanceof ApiError && error.status === 401) clear();
      else setAccountError(error instanceof Error ? error.message : "Could not load your account.");
    } finally { if (request === authGeneration.current) setLoading(false); }
  }, [clear, reloadFeed, reloadNotifications, reloadConversations]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!socket || !connected) return;
    const inboxChanged = () => { void reloadConversations(); };
    const noticesChanged = () => { void reloadNotifications(); };
    socket.on("message:new", inboxChanged);
    socket.on("notification:new", noticesChanged);
    // Reconcile events missed while a phone was offline or its browser was suspended.
    const timer = window.setTimeout(() => { inboxChanged(); noticesChanged(); }, 0);
    return () => {
      window.clearTimeout(timer);
      socket.off("message:new", inboxChanged); socket.off("notification:new", noticesChanged);
    };
  }, [socket, connected, reloadConversations, reloadNotifications]);

  const toggleLike = useCallback(async (postId: string, liked: boolean) => {
    const result = await apiRequest<{ liked: boolean; likeCount: number }>(`/api/posts/${postId}/like`, {
      method: "PUT", body: JSON.stringify({ liked }),
    });
    setPosts((current) => current.map((post) => post.id === postId ? { ...post, liked: result.liked, likes: result.likeCount } : post));
  }, [setPosts]);

  const toggleFollow = useCallback(async (userId: string, isFollowing: boolean) => {
    await apiRequest(`/api/users/${userId}/follow`, { method: "PUT", body: JSON.stringify({ following: !isFollowing }) });
    await reloadFeed();
  }, [reloadFeed]);

  const createPost = useCallback(async (image: File, caption: string) => {
    const form = new FormData(); form.append("image", image); form.append("caption", caption);
    await apiRequest("/api/posts", { method: "POST", body: form });
    await reloadFeed();
  }, [reloadFeed]);

  const deletePost = useCallback(async (postId: string) => {
    await apiRequest(`/api/posts/${postId}`, { method: "DELETE" });
    setPosts((current) => current.filter((post) => post.id !== postId));
  }, [setPosts]);

  const markConversationRead = useCallback((conversationId: string) => {
    setConversations((current) => current.map((item) => item.id === conversationId ? { ...item, unread: false } : item));
  }, [setConversations]);

  const markNotificationRead = useCallback(async (createdAt: string) => {
    const result = socketResult<{ readThrough: string }>(await requireSocket(socket).timeout(SOCKET_ACK_TIMEOUT_MS).emitWithAck("notification:read", { createdAt }));
    setNotifications((current) => current.map((item) => item.createdAt && item.createdAt <= result.readThrough ? { ...item, read: true } : item));
  }, [socket, setNotifications]);

  const markAllNotificationsRead = async () => {
    const latest = notificationPage.items[0]?.createdAt;
    if (latest) await markNotificationRead(latest);
  };

  const setConversationMessages = useCallback((username: string, thread: DemoMessage[]) => setMessages((current) => {
    const merged = new Map((current[username] ?? []).map((message) => [message.id, message]));
    thread.forEach((message) => merged.set(message.id, { ...message, seen: merged.get(message.id)?.seen ?? message.seen }));
    return { ...current, [username]: [...merged.values()].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? "") || a.id.localeCompare(b.id)) };
  }), []);
  const appendMessage = useCallback((username: string, message: DemoMessage) => setConversationMessages(username, [message]), [setConversationMessages]);
  const markMessagesSeen = useCallback((username: string, lastReadAt: string) => setMessages((current) => ({
    ...current,
    [username]: (current[username] ?? []).map((message) => message.createdAt && message.createdAt <= lastReadAt ? { ...message, seen: true } : message),
  })), []);
  const logout = useCallback(async () => {
    try { await apiRequest("/api/auth/logout", { method: "POST" }); }
    catch (error) { if (!(error instanceof ApiError && error.status === 401)) throw error; }
    authGeneration.current += 1;
    clear(); setLoading(false);
  }, [clear]);

  return {
    me, loading, accountError, socket, connected, refresh, logout,
    posts: feedPage.items, notifications: notificationPage.items, conversations: conversationPage.items,
    unreadConversations: new Set(conversationPage.items.filter((item) => item.unread).map((item) => item.otherUser.username)),
    feedPage, notificationPage, conversationPage, reloadConversations, messages,
    toggleLike, toggleFollow, createPost, deletePost, markConversationRead,
    markNotificationRead, markAllNotificationsRead, setConversationMessages, appendMessage, markMessagesSeen,
  };
}
