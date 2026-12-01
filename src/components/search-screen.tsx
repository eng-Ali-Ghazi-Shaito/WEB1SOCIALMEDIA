"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/avatar";
import { Icon } from "@/components/icon";
import { SidePanel } from "@/components/side-panel";
import { apiRequest } from "@/lib/api-client";
import type { UserSearchResult } from "@/types/user.types";
import { SEARCH_DEBOUNCE_MS } from "@/lib/ui-constants";

export function SearchScreen() {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<UserSearchResult[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    const normalized = query.trim();
    if (!normalized) return;
    let active = true;
    const timer = setTimeout(() => {
      void apiRequest<{ users: UserSearchResult[] }>(`/api/users?q=${encodeURIComponent(normalized)}`)
        .then(({ users: result }) => { if (active) { setUsers(result); setError(""); } })
        .catch((requestError: unknown) => { if (active) setError(requestError instanceof Error ? requestError.message : "Search failed."); });
    }, SEARCH_DEBOUNCE_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [query]);

  return <SidePanel title="Search">
    <div className="search-box">
      <label className="search-field">
        <Icon name="search" size={16} />
        <input aria-label="Search" maxLength={30} onChange={(event) => { setQuery(event.target.value); if (!event.target.value.trim()) setUsers([]); }} placeholder="Search" value={query} />
        {query && <button aria-label="Clear search" className="search-clear" onClick={() => { setQuery(""); setUsers([]); setError(""); }} type="button"><Icon name="close" size={10} /></button>}
      </label>
    </div>
    <div className="panel-list">
      {!query.trim() && <h2 className="panel-label">Search for people</h2>}
      {users.map((user) => <Link className="panel-row" href={`/users/${user.username}`} key={user.id}>
        <Avatar name={user.fullName} src={user.avatarUrl ?? ""} />
        <span className="panel-row-copy"><strong>{user.username}</strong><span>{user.fullName}</span></span>
      </Link>)}
      {query.trim() && !users.length && !error && <p className="panel-empty">No results found.</p>}
      {error && <p className="form-message form-error">{error}</p>}
    </div>
  </SidePanel>;
}
