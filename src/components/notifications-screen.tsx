"use client";

import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { useDemo } from "@/components/demo-provider";
import { MobileTopBar } from "@/components/mobile-top-bar";
import { SidePanel } from "@/components/side-panel";
import { useState } from "react";

export function NotificationsScreen() {
  const [actionError, setActionError] = useState("");
  const {
    markAllNotificationsRead,
    markNotificationRead,
    notifications,
    notificationPage,
  } = useDemo();
  const hasUnread = notifications.some((item) => !item.read);

  return (
    <SidePanel
      action={
        hasUnread && (
          <button className="text-link" onClick={() => { void markAllNotificationsRead().catch((error: unknown) => setActionError(error instanceof Error ? error.message : "Could not mark notifications read.")); }} type="button">
            Mark all as read
          </button>
        )
      }
      mobileBar={<MobileTopBar backHref="/feed" title="Notifications" />}
      title="Notifications"
    >
      <div className="panel-list">
        {actionError && <p className="form-message form-error">{actionError}</p>}
        {notificationPage.error && <p role="alert">{notificationPage.error} <button onClick={() => void notificationPage.reload()}>Retry</button></p>}
        {notifications.map((item) => {
          const profileHref = `/users/${item.actor.username}`;
          return (
            <article
              className="panel-row"
              key={item.id}
              onClick={() => { if (item.createdAt && !item.read) void markNotificationRead(item.createdAt).catch((error: unknown) => setActionError(error instanceof Error ? error.message : "Could not mark notification read.")); }}
            >
              <Link href={profileHref}>
                <Avatar name={item.actor.fullName} src={item.actor.avatarUrl} />
              </Link>
              <p className="panel-row-text">
                <Link href={profileHref}>{item.actor.username}</Link>{" "}
                {item.kind === "like" ? "liked your photo." : "started following you."}{" "}
                <time>{item.timeLabel}</time>
              </p>
              {!item.read && <span aria-label="Unread" className="unread-dot" role="img" />}
              {item.kind === "like" && item.postImage ? (
                <Link
                  aria-label="View liked photo"
                  className="panel-thumbnail"
                  href="/feed"
                  style={{ backgroundImage: `url("${item.postImage}")` }}
                />
              ) : (
                <Link className="btn btn-secondary" href={profileHref}>View profile</Link>
              )}
            </article>
          );
        })}
        {notificationPage.cursor && <button className="btn btn-secondary" disabled={notificationPage.loading} onClick={notificationPage.loadMore}>Load more</button>}
        {!notifications.length && !notificationPage.error && !notificationPage.loading && (
          <div className="empty-state">
            <h2>Activity on your posts</h2>
            <p>When someone likes your photos or follows you, you&apos;ll see it here.</p>
          </div>
        )}
      </div>
    </SidePanel>
  );
}
