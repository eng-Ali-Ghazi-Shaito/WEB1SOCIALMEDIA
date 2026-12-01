"use client";

import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { useDemo } from "@/components/demo-provider";

export function RightRail() {
  const { me } = useDemo();
  if (!me) return null;
  return <aside className="right-rail">
    <div className="rail-row rail-account">
      <Link href={`/users/${me.username}`}><Avatar name={me.fullName} src={me.avatarUrl ?? ""} /></Link>
      <span className="rail-copy"><Link href={`/users/${me.username}`}>{me.username}</Link><small>{me.fullName}</small></span>
    </div>
    <div className="rail-heading"><span>Discover people</span><Link href="/search">Search</Link></div>
    <p className="panel-empty">Search for people to find accounts to follow.</p>
    <p className="rail-footer">© 2026 MACGRAM</p>
  </aside>;
}
