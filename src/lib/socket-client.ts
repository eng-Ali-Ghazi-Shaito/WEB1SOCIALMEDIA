import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents, SocketAck } from "@/types/websockets";

export type BrowserSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function socketResult<T>(result: SocketAck<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

export function requireSocket(socket: BrowserSocket | null): BrowserSocket {
  if (!socket?.connected) throw new Error("Connection lost. Reconnect before trying again.");
  return socket;
}
