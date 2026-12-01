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
  const [result, setResult] = useState<{ query: string; users: UserSearchResult[]; error: string } | null>(null);
  const normalized = query.trim();
  const current = result?.query === normalized ? result : null;
  useEffect(() => {
    if (!normalized) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void apiRequest<{ users: UserSearchResult[] }>(`/api/users?q=${encodeURIComponent(normalized)}`, { signal: controller.signal })
        .then(({ users }) => { if (!controller.signal.aborted) setResult({ query: normalized, users, error: "" }); })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setResult({ query: normalized, users: [], error: error instanceof Error ? error.message : "Search failed." });
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [normalized]);

  return <SidePanel title="Search">
    <div className="search-box">
      <label className="search-field">
        <Icon name="search" size={16} />
        <input aria-label="Search" maxLength={30} onChange={(event) => setQuery(event.target.value)} placeholder="Search" value={query} />
        {query && <button aria-label="Clear search" className="search-clear" onClick={() => setQuery("")} type="button"><Icon name="close" size={10} /></button>}
      </label>
    </div>
    <div className="panel-list">
      {!query.trim() && <h2 className="panel-label">Search for people</h2>}
      {normalized && !current && <p className="panel-empty" role="status">Searching…</p>}
      {current?.users.map((user) => <Link className="panel-row" href={`/users/${user.username}`} key={user.id}>
        <Avatar name={user.fullName} src={user.avatarUrl ?? ""} />
        <span className="panel-row-copy"><strong>{user.username}</strong><span>{user.fullName}</span></span>
      </Link>)}
      {current && !current.users.length && !current.error && <p className="panel-empty">No results found.</p>}
      {current?.error && <p className="form-message form-error" role="alert">{current.error}</p>}
    </div>
  </SidePanel>;
}
