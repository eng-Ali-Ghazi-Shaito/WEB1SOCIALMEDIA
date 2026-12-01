"use client";

import { useCallback, useRef, useState } from "react";
import { apiRequest } from "@/lib/api-client";

export function useApiPage<T, P extends { nextCursor: string | null }>(path: string, select: (page: P) => T[]) {
  const [items, setItems] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async (nextCursor?: string) => {
    const request = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const page = await apiRequest<P>(`${path}${nextCursor ? `?cursor=${encodeURIComponent(nextCursor)}` : ""}`);
      if (generation.current !== request) return;
      setItems((current) => nextCursor ? [...current, ...select(page)] : select(page));
      setCursor(page.nextCursor);
    } catch (failure) {
      if (generation.current === request) setError(failure instanceof Error ? failure.message : "Could not load this page.");
    } finally {
      if (generation.current === request) setLoading(false);
    }
  }, [path, select]);
  const reset = useCallback(() => {
    generation.current += 1;
    setItems([]); setCursor(null); setError(""); setLoading(false);
  }, []);
  const reload = useCallback(() => load(), [load]);
  const loadMore = () => { if (cursor && !loading) void load(cursor); };
  return { items, setItems, cursor, loading, error, reload, loadMore, reset };
}
