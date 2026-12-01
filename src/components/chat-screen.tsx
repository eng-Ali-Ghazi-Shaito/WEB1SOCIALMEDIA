"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Avatar } from "@/components/avatar";
import { ChatComposer } from "@/components/chat-composer";
import { ChatMessages } from "@/components/chat-messages";
import { useDemo } from "@/components/demo-provider";
import { useChatThread } from "@/components/use-chat-thread";
import { Icon } from "@/components/icon";

export function ChatScreen({ conversationId: username }: { conversationId: string }) {
  const { me } = useDemo();
  const chat = useChatThread(username);
  const scroller = useRef<HTMLDivElement>(null);
  const lastId = chat.thread.at(-1)?.id;
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight; }, [lastId, chat.typing]);
  if (!chat.contact) return <div className="chat-thread"><div className="empty-state"><h2>{chat.error || "Loading conversation…"}</h2><Link href="/conversations">Back to messages</Link></div></div>;
  const contact = chat.contact;
  const profileHref = `/users/${contact.username}`;
  return <section className="chat-thread">
    <header className="chat-header">
      <Link aria-label="Back to messages" className="icon-button chat-back" href="/conversations"><Icon name="arrow" /></Link>
      <Link className="chat-contact" href={profileHref}><Avatar name={contact.fullName} src={contact.avatarUrl ?? ""} /><span><strong>{contact.fullName}</strong><small>{contact.username}</small></span></Link>
    </header>
    <div aria-live="polite" className="chat-scroll" ref={scroller}>
      <div className="chat-intro"><Avatar name={contact.fullName} size="huge" src={contact.avatarUrl ?? ""} /><strong>{contact.fullName}</strong><Link className="btn btn-secondary" href={profileHref}>View profile</Link></div>
      {chat.error && <p className="form-message form-error">{chat.error}</p>}
      {!chat.connected && <p role="status">Chat disconnected. Reconnect or sign in again.</p>}
      {chat.cursor && <button className="btn btn-secondary" disabled={chat.loading} onClick={chat.loadOlder}>Load older messages</button>}
      <ChatMessages contact={{ username: contact.username, fullName: contact.fullName, avatarUrl: contact.avatarUrl ?? "", bio: contact.bio ?? "", followers: contact.followerCount, following: contact.followingCount }} currentUsername={me?.username ?? ""} thread={chat.thread} typing={chat.typing} />
    </div>
    <ChatComposer onSend={chat.send} onTyping={chat.reportTyping} />
  </section>;
}
