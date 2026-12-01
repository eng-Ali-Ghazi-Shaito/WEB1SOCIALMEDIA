"use client";

import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { useDemo } from "@/components/demo-provider";
import { MobileTopBar } from "@/components/mobile-top-bar";
import { isActivePath, WithPathname } from "@/components/navigation";

export function ConversationsScreen() {
  const { conversations, unreadConversations, me, conversationPage } = useDemo();
  return (
    <aside className="inbox-list">
      <MobileTopBar backHref="/feed" title={me?.username ?? "Messages"} />
      <header className="inbox-list-header">
        <h1>{me?.username}</h1>
        <h2>Messages</h2>
      </header>
      <WithPathname>
        {(pathname) => conversations.map((conversation) => {
          const user = conversation.otherUser;
          const href = `/conversations/${user.username}`;
          const last = conversation.lastMessage;
          const unread = unreadConversations.has(user.username);
          const prefix = last?.senderId === me?.id ? "You: " : "";
          return (
            <Link className={`inbox-row${isActivePath(pathname, href) ? " inbox-row-active" : ""}`} href={href} key={conversation.id}>
              <Avatar name={user.fullName} size="large" src={user.avatarUrl ?? ""} />
              <span className={`inbox-row-copy${unread ? " inbox-row-unread" : ""}`}>
                <span className="inbox-row-name">{user.fullName}</span>
                <span className="inbox-row-preview">
                  <span>{last ? `${prefix}${last.body}` : "Say hello"}</span>
                  {last && <small> • {new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(last.createdAt))}</small>}
                </span>
              </span>
              {unread && <span aria-label="Unread" className="unread-dot" role="img" />}
            </Link>
          );
        })}
      </WithPathname>
      {conversationPage.error && <p role="alert">{conversationPage.error} <button onClick={() => void conversationPage.reload()}>Retry</button></p>}
      {conversationPage.cursor && <button disabled={conversationPage.loading} onClick={conversationPage.loadMore}>Load more conversations</button>}
      {!conversations.length && !conversationPage.error && !conversationPage.loading && <p className="panel-empty">Your conversations will appear here.</p>}
    </aside>
  );
}
