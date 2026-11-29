import type { SocketAck } from "@/types/websockets";
import { HttpException } from "@/util/exceptions/http/HttpException";
import { logger } from "@/util/logger";

// This type describes the callback a Socket.IO client provides for an event acknowledgement.
export type SocketAcknowledgement<T> = (result: SocketAck<T>) => void;

// Runtime network data can omit the callback even though TypeScript requires it for normal clients.
export function getSocketAcknowledgement<T>(
  value: unknown,
): SocketAcknowledgement<T> | undefined {
  return typeof value === "function"
    ? (value as SocketAcknowledgement<T>)
    : undefined;
}

// This keeps expected errors readable and hides unexpected server details from clients.
export function sendSocketError<T>(
  acknowledge: SocketAcknowledgement<T>,
  error: unknown,
  eventName: string,
): void {
  if (error instanceof HttpException) {
    acknowledge({
      ok: false,
      error: { code: error.code, message: error.message },
    });
    return;
  }

  logger.error(`Socket event failed: ${eventName}`, error);
  acknowledge({
    ok: false,
    error: { code: "INTERNAL_ERROR", message: "Internal server error" },
  });
}

// Malformed payloads receive one predictable error shape across all socket controllers.
export function sendInvalidPayload<T>(acknowledge: SocketAcknowledgement<T>): void {
  acknowledge({
    ok: false,
    error: { code: "BAD_REQUEST", message: "Invalid event payload" },
  });
}
