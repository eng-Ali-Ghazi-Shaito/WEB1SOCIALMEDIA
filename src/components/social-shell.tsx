"use client";

import type { ReactNode } from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useDemo } from "@/components/demo-provider";
import { MobileTabs } from "@/components/mobile-tabs";
import { Sidebar } from "@/components/sidebar";

export function SocialShell({ children }: { children: ReactNode }) {
  const { notifications, unreadConversations, loading, me, accountError, refresh } = useDemo();
  const router = useRouter();
  useEffect(() => { if (!loading && !me && !accountError) router.replace("/login"); }, [loading, me, accountError, router]);
  const unreadNotifications = notifications.filter((item) => !item.read).length;
  if (accountError) return <div className="empty-state" role="alert"><p>{accountError}</p><button className="btn btn-primary" onClick={() => void refresh()}>Retry</button></div>;
  if (!me) return <div className="empty-state" role="status">Loading your account…</div>;

  return (
    <div className="social-shell">
      <Sidebar
        unreadMessages={unreadConversations.size}
        unreadNotifications={unreadNotifications}
      />
      <main className="main-column">{children}</main>
      <MobileTabs unreadMessages={unreadConversations.size} />
    </div>
  );
}
