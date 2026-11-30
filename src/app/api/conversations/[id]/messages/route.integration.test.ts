import { randomUUID } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { MESSAGE_PAGE_SIZE } from "@/config/constants";
import { PrismaClient } from "@/generated/prisma/client";
import { ChatRepository } from "@/repositories/chat.repository";
import { ConversationRepository, conversationRepository } from "@/repositories/conversation.repository";
import { authenticationService } from "@/services/Authentication.service";
import { ChatService } from "@/services/Chat.service";
import type { ConversationMessagesPage } from "@/types/conversation.types";

import { GET } from "./route";

const databaseUrl = process.env.API16_TEST_DATABASE_URL;
const [viewerId, peerId, outsiderId] = Array.from({ length: 3 }, () => randomUUID());
const userIds = [viewerId, peerId, outsiderId];
const tokens = new Map<string, string>();
let db: PrismaClient<"error" | "query">;
let reader: PrismaClient;

function invoke(id: string, userId: string | null = viewerId, query = "") {
  const url = `http://localhost:3000/api/conversations/${encodeURIComponent(id)}/messages${query}`;
  const headers = userId ? { cookie: `${ACCESS_TOKEN_COOKIE}=${tokens.get(userId)}` } : undefined;
  return GET(new NextRequest(url, { headers }), { params: Promise.resolve({ id }) });
}

async function readPage(id: string, cursor?: string | null): Promise<ConversationMessagesPage> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : "";
  const response = await invoke(id, viewerId, query);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return response.json();
}

describe.skipIf(!databaseUrl)("API #16 against PostgreSQL", () => {
  beforeAll(async () => {
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl, options: "-c timezone=UTC" }),
      log: [{ emit: "event", level: "query" }, { emit: "event", level: "error" }],
    });
    reader = new PrismaClient({
      adapter: new PrismaPg({ connectionString: databaseUrl, options: "-c timezone=Asia/Beirut" }),
    });
    await db.user.createMany({
      data: userIds.map((id) => ({
        id,
        username: id.replaceAll("-", "").slice(0, 30),
        email: `${id}@api16.example.invalid`,
        fullName: "Message history test user",
        passwordHash: "unused-test-password-hash",
        emailVerifiedAt: new Date(),
      })),
    });
    for (const id of userIds) tokens.set(id, await authenticationService.generateToken(id));
  });

  beforeEach(async () => {
    await db.conversation.deleteMany({ where: { userAId: { in: userIds }, userBId: { in: userIds } } });
    const repository = new ConversationRepository(reader);
    vi.spyOn(conversationRepository, "findMessagePage").mockImplementation(repository.findMessagePage.bind(repository));
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    try {
      if (db) await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await Promise.all([db?.$disconnect(), reader?.$disconnect()]);
    }
  });

  it("returns the message saved by the socket's chat service to both participants only", async () => {
    const service = new ChatService(new ChatRepository(db));
    const { message } = await service.sendMessage(viewerId, {
      recipientId: peerId,
      clientMessageId: randomUUID(),
      body: "Saved while the recipient is offline",
    });
    const id = message.conversationId;
    const expected = { messages: [message], nextCursor: null };

    expect(await readPage(id)).toEqual(expected);
    const peer = await invoke(id, peerId);
    expect(peer.status).toBe(200);
    expect(await peer.json()).toEqual(expected);

    const outsider = await invoke(id, outsiderId);
    const missing = await invoke(randomUUID(), outsiderId);
    expect(outsider.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await outsider.json()).toEqual(await missing.json());
  });

  it("paginates tied timestamps and resumes after the boundary message is deleted", async () => {
    const [userAId, userBId] = [viewerId, peerId].sort();
    const { id: conversationId } = await db.conversation.create({
      data: { userAId, userBId },
      select: { id: true },
    });
    expect(await readPage(conversationId)).toEqual({ messages: [], nextCursor: null });

    const createdAt = new Date("2026-11-01T12:30:00.123Z");
    const ids = Array.from({ length: MESSAGE_PAGE_SIZE + 2 }, () => randomUUID()).sort().reverse();
    await db.message.createMany({
      data: ids.map((id) => ({
        id, conversationId, senderId: peerId, clientMessageId: randomUUID(), body: "Test message", createdAt,
      })),
    });

    const first = await readPage(conversationId);
    expect(first.messages.map(({ id }) => id)).toEqual(ids.slice(0, MESSAGE_PAGE_SIZE));
    const boundary = ids[MESSAGE_PAGE_SIZE - 1];
    expect(first.nextCursor).toBe(`${createdAt.toISOString()}_${boundary}`);

    await db.message.delete({ where: { id: boundary }, select: { id: true } });
    await db.message.create({
      data: { conversationId, senderId: peerId, clientMessageId: randomUUID(), body: "Newer message" },
      select: { id: true },
    });

    const second = await readPage(conversationId, first.nextCursor);
    expect(second.messages.map(({ id }) => id)).toEqual(ids.slice(MESSAGE_PAGE_SIZE));
    expect(second.nextCursor).toBeNull();
  });

  it("validates the cookie, conversation ID, and single cursor before accessing history", async () => {
    expect((await invoke(randomUUID(), null)).status).toBe(401);
    expect((await invoke("invalid-id")).status).toBe(400);
    expect((await invoke(randomUUID(), viewerId, "?cursor=invalid")).status).toBe(400);
    expect((await invoke(randomUUID(), viewerId, "?cursor=x&cursor=y")).status).toBe(400);
    expect((await invoke(randomUUID(), viewerId, "?limit=50")).status).toBe(400);
    expect(conversationRepository.findMessagePage).not.toHaveBeenCalled();
  });
});
