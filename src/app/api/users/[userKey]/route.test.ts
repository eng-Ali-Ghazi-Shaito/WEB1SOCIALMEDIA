import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { PROFILE_POSTS_PAGE_SIZE } from "@/config/constants";
import { userRepository } from "@/repositories/user.repository";
import { authenticationService } from "@/services/Authentication.service";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { GET } from "./route";

const VIEWER_ID = "11111111-aaaa-4111-8111-111111111111";
const TARGET_ID = "22222222-bbbb-4222-8222-222222222222";
const POST_ID = "33333333-cccc-4333-8333-333333333333";
const CREATED_AT = new Date("2026-11-01T12:30:00.123Z");
let accessToken: string;

const PROFILE = {
  id: TARGET_ID,
  username: "carl_test",
  fullName: "Carl Test",
  bio: null,
  avatarUrl: null,
  postCount: 1,
  followerCount: 0,
  followingCount: 0,
  isFollowing: false,
  conversationId: null,
  posts: [{ id: POST_ID, imageUrl: "https://example.com/a.jpg", createdAt: CREATED_AT }],
};

function invoke(userKey = "carl_test", query = "", token: string | null = accessToken) {
  const request = new NextRequest(`http://localhost:3000/api/users/${userKey}${query}`, {
    headers: token ? { cookie: `${ACCESS_TOKEN_COOKIE}=${token}` } : undefined,
  });
  return GET(request, { params: Promise.resolve({ userKey }) });
}

beforeAll(async () => {
  accessToken = await authenticationService.generateToken(VIEWER_ID);
});

beforeEach(() => {
  vi.spyOn(userRepository, "findProfile").mockResolvedValue(PROFILE);
});

afterEach(() => vi.restoreAllMocks());

describe("GET /api/users/:username", () => {
  it("returns the profile with its posts", async () => {
    const response = await invoke();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ...PROFILE,
      posts: [{ id: POST_ID, imageUrl: "https://example.com/a.jpg", createdAt: CREATED_AT.toISOString() }],
      nextCursor: null,
    });
    expect(userRepository.findProfile).toHaveBeenCalledExactlyOnceWith(
      "carl_test", VIEWER_ID, undefined, PROFILE_POSTS_PAGE_SIZE + 1,
    );
  });

  it("lowercases the username from the path", async () => {
    expect((await invoke("CARL_TEST")).status).toBe(200);
    expect(userRepository.findProfile).toHaveBeenCalledExactlyOnceWith(
      "carl_test", VIEWER_ID, undefined, PROFILE_POSTS_PAGE_SIZE + 1,
    );
  });

  it("returns a nextCursor when another page exists", async () => {
    const posts = Array.from({ length: PROFILE_POSTS_PAGE_SIZE + 1 }, (_, i) => ({
      id: `${i}`.padStart(8, "0") + "-cccc-4333-8333-333333333333",
      imageUrl: "https://example.com/a.jpg",
      createdAt: CREATED_AT,
    }));
    vi.spyOn(userRepository, "findProfile").mockResolvedValue({ ...PROFILE, posts });

    const body = await (await invoke()).json();
    expect(body.posts).toHaveLength(PROFILE_POSTS_PAGE_SIZE);
    expect(body.nextCursor).toBe(
      `${CREATED_AT.toISOString()}_${posts[PROFILE_POSTS_PAGE_SIZE - 1].id}`,
    );
  });

  it("answers 404 for a missing or unverified user", async () => {
    vi.spyOn(userRepository, "findProfile").mockResolvedValue(null);
    expect((await invoke("ghost")).status).toBe(404);
  });

  it.each(["?cursor=", "?cursor=abc", "?cursor=a&cursor=b", "?limit=5"])(
    "rejects an invalid query before database access (%s)",
    async (query) => {
      expect((await invoke("carl_test", query)).status).toBe(400);
      expect(userRepository.findProfile).not.toHaveBeenCalled();
    },
  );

  it.each([null, "invalid-token"])("requires a valid access cookie (%s)", async (token) => {
    expect((await invoke("carl_test", "", token)).status).toBe(401);
    expect(userRepository.findProfile).not.toHaveBeenCalled();
  });

  it("answers 503 when the database is unreachable", async () => {
    vi.spyOn(userRepository, "findProfile").mockRejectedValue(
      new DatabaseConnectionException(new Error("connection refused")),
    );
    expect((await invoke()).status).toBe(503);
  });
});