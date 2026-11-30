import { randomUUID } from "node:crypto";

import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { NOTIFICATION_PAGE_SIZE } from "@/config/constants";
import { PrismaClient } from "@/generated/prisma/client";
import { NotificationFeedRepository, notificationFeedRepository } from "@/repositories/notification-feed.repository";
import { NotificationRepository } from "@/repositories/notification.repository";
import { PostLikeRepository } from "@/repositories/post-like.repository";
import { authenticationService } from "@/services/Authentication.service";
import { NotificationService } from "@/services/Notification.service";
import { PostLikeService } from "@/services/post-like.service";
import type { NotificationPage } from "@/types/notification.types";

import { GET } from "./route";

const databaseUrl = process.env.API17_TEST_DATABASE_URL;
const [recipientId, actorId, otherId] = Array.from({ length: 3 }, () => randomUUID());
const userIds = [recipientId, actorId, otherId];
const tokens = new Map<string, string>();
let db: PrismaClient<"error" | "query">;
let reader: PrismaClient;

function username(id: string) {
  return id.replaceAll("-", "").slice(0, 30);
}

function createPostData(id = randomUUID()) {
  return { id, authorId: recipientId, imageUrl: `https://example.invalid/${id}.jpg`, imageKey: `api17-test/${id}` };
}

function invoke(userId: string | null = recipientId, query = "") {
  const headers = userId ? { cookie: `${ACCESS_TOKEN_COOKIE}=${tokens.get(userId)}` } : undefined;
  return GET(new NextRequest(`http://localhost:3000/api/notifications${query}`, { headers }), undefined);
}

async function readPage(userId: string = recipientId, cursor?: string | null): Promise<NotificationPage> {
  const query = cursor ? `?${new URLSearchParams({ cursor })}` : "";
  const response = await invoke(userId, query);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  return response.json();
}

describe.skipIf(!databaseUrl)("API #17 against PostgreSQL", () => {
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
        username: username(id),
        email: `${id}@api17.example.invalid`,
        fullName: "Notification test user",
        passwordHash: "unused-test-password-hash",
        emailVerifiedAt: new Date(),
      })),
    });
    for (const id of userIds) tokens.set(id, await authenticationService.generateToken(id));
  });

  beforeEach(async () => {
    await db.notification.deleteMany({ where: { recipientId: { in: userIds } } });
    await db.post.deleteMany({ where: { authorId: recipientId } });
    const repository = new NotificationFeedRepository(reader);
    vi.spyOn(notificationFeedRepository, "findPage").mockImplementation(repository.findPage.bind(repository));
  });

  afterEach(() => vi.restoreAllMocks());

  afterAll(async () => {
    try {
      if (db) await db.user.deleteMany({ where: { id: { in: userIds } } });
    } finally {
      await Promise.all([db?.$disconnect(), reader?.$disconnect()]);
    }
  });

  it("lists each recipient's own notifications and reflects the socket read cutoff", async () => {
    expect(await readPage()).toEqual({ notifications: [], nextCursor: null });
    const followedAt = new Date("2026-11-01T12:30:00.123Z");
    const [followId, otherNoticeId] = [randomUUID(), randomUUID()];
    await db.notification.createMany({
      data: [
        { id: followId, actorId, recipientId, type: "FOLLOW", createdAt: followedAt },
        { id: otherNoticeId, actorId, recipientId: otherId, type: "FOLLOW", createdAt: followedAt },
      ],
    });
    const post = createPostData();
    await db.post.create({ data: post, select: { id: true } });
    await new PostLikeService(new PostLikeRepository(db)).setLike(post.id, actorId, { liked: true });

    const first = await readPage();
    expect(first.notifications.map(({ type }) => type)).toEqual(["LIKE", "FOLLOW"]);
    expect(first.notifications[0].post).toEqual({ id: post.id, imageUrl: post.imageUrl });
    expect(first.notifications[1]).toEqual({
      id: followId,
      type: "FOLLOW",
      actor: { id: actorId, username: username(actorId), avatarUrl: null },
      post: null,
      read: false,
      createdAt: followedAt.toISOString(),
    });
    expect(first.nextCursor).toBeNull();

    await new NotificationService(new NotificationRepository(db)).markReadThrough(recipientId, followedAt.toISOString());
    expect((await readPage()).notifications.map(({ read }) => read)).toEqual([false, true]);
    const other = await readPage(otherId);
    expect(other.notifications.map(({ id, read }) => ({ id, read }))).toEqual([{ id: otherNoticeId, read: false }]);
  });

  it("paginates notifications with tied timestamps by ID after deletion", async () => {
    const ids = Array.from({ length: NOTIFICATION_PAGE_SIZE + 2 }, () => randomUUID()).sort().reverse();
    const posts = ids.map(() => createPostData());
    const createdAt = new Date("2026-11-01T12:30:00.123Z");
    await db.post.createMany({ data: posts });
    await db.notification.createMany({
      data: ids.map((id, index) => ({
        id, recipientId, actorId, postId: posts[index].id, type: "LIKE", createdAt,
      })),
    });

    const first = await readPage();
    expect(first.notifications.map(({ id }) => id)).toEqual(ids.slice(0, NOTIFICATION_PAGE_SIZE));
    const boundary = ids[NOTIFICATION_PAGE_SIZE - 1];
    expect(first.nextCursor).toBe(`${createdAt.toISOString()}_${boundary}`);

    await db.notification.delete({ where: { id: boundary }, select: { id: true } });
    const second = await readPage(recipientId, first.nextCursor);
    expect(second.notifications.map(({ id }) => id)).toEqual(ids.slice(NOTIFICATION_PAGE_SIZE));
    expect(second.nextCursor).toBeNull();
  });

  it("rejects requests with no login, an invalid cursor, or unexpected query fields", async () => {
    expect((await invoke(null)).status).toBe(401);
    expect((await invoke(recipientId, "?cursor=bad")).status).toBe(400);
    expect((await invoke(recipientId, "?cursor=x&cursor=y")).status).toBe(400);
    expect((await invoke(recipientId, `?recipientId=${otherId}`)).status).toBe(400);
    expect(notificationFeedRepository.findPage).not.toHaveBeenCalled();
  });
});
