"use client";

import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import type { BrowserSocket } from "@/lib/socket-client";

interface Connection {
  userId: string;
  socket: BrowserSocket;
  connected: boolean;
}

export function useSocialSocket(userId: string | undefined) {
  const [connection, setConnection] = useState<Connection | null>(null);
  useEffect(() => {
    if (!userId) return;
    const socket: BrowserSocket = io({ autoConnect: false });
    socket.on("connect", () => setConnection({ userId, socket, connected: true }));
    socket.on("disconnect", () => setConnection({ userId, socket, connected: false }));
    socket.on("connect_error", () => setConnection({ userId, socket, connected: false }));
    socket.connect();
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [userId]);
  return connection?.userId === userId ? connection : null;
}
