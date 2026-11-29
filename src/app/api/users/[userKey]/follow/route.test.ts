import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { FOLLOW_CHANGE_LIMIT, FOLLOW_WINDOW_MINUTES } from "@/config/constants";
import { userRepository } from "@/repositories/user.repository";
import { authenticationService } from "@/services/Authentication.service";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { PUT } from "./route";

const VIEWER_ID = "11111111-aaaa-4111-8111-111111111111";
const TARGET_ID = "22222222-bbbb-4222-8222-222222222222";
let accessToken: string;

function invoke(
  userKey: string = TARGET_ID,
  body: unknown = { following: true },
  token: string | null = accessToken,
  origin?: string,
) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.cookie = `${ACCESS_TOKEN_COOKIE}=${token}`;
  if (origin) headers.origin = origin;

  const request = new NextRequest(`http://localhost:3000/api/users/${userKey}/follow`, {
    method: "PUT",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return PUT(request, { params: Promise.resolve({ userKey }) });
}

beforeAll(async () => {
  accessToken = await authenticationService.generateToken(VIEWER_ID);
});

beforeEach(() => {
  vi.spyOn(userRepository, "setFollow").mockResolvedValue("ok");
});

afterEach(() => vi.restoreAllMocks());

describe("PUT /api/users/:id/follow", () => {
  it("follows the target user", async () => {
    const response = await invoke();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: true });
    expect(userRepository.setFollow).toHaveBeenCalledExactlyOnceWith(
      VIEWER_ID,
      TARGET_ID,
      true,
      FOLLOW_CHANGE_LIMIT,
      FOLLOW_WINDOW_MINUTES,
    );
  });

  it("unfollows the target user", async () => {
    vi.spyOn(userRepository, "setFollow").mockResolvedValue("ok");

    const response = await invoke(TARGET_ID, { following: false });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ following: false });
    expect(userRepository.setFollow).toHaveBeenCalledExactlyOnceWith(
      VIEWER_ID,
      TARGET_ID,
      false,
      FOLLOW_CHANGE_LIMIT,
      FOLLOW_WINDOW_MINUTES,
    );
  });

  it("rejects following yourself", async () => {
    const response = await invoke(VIEWER_ID);

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("CANNOT_FOLLOW_SELF");
    expect(userRepository.setFollow).not.toHaveBeenCalled();
  });

  it("answers 404 for a missing or unverified user", async () => {
    vi.spyOn(userRepository, "setFollow").mockResolvedValue("not-found");
    expect((await invoke()).status).toBe(404);
  });

  it("rejects an id that is not a UUID before database access", async () => {
    expect((await invoke("not-a-uuid")).status).toBe(400);
    expect(userRepository.setFollow).not.toHaveBeenCalled();
  });

  it.each([{}, { following: "yes" }, { following: true, extra: 1 }, "not json"])(
    "rejects an invalid body (%s)",
    async (body) => {
      expect((await invoke(TARGET_ID, body)).status).toBe(400);
      expect(userRepository.setFollow).not.toHaveBeenCalled();
    },
  );

  it.each([null, "invalid-token"])("requires a valid access cookie (%s)", async (token) => {
    expect((await invoke(TARGET_ID, { following: true }, token)).status).toBe(401);
    expect(userRepository.setFollow).not.toHaveBeenCalled();
  });

  it("blocks a cross-site request", async () => {
    const response = await invoke(TARGET_ID, { following: true }, accessToken, "https://evil.com");

    expect(response.status).toBe(403);
    expect(userRepository.setFollow).not.toHaveBeenCalled();
  });

  it("answers 429 once the hourly follow limit is spent", async () => {
    vi.spyOn(userRepository, "setFollow").mockResolvedValue("rate-limited");

    const response = await invoke();

    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("answers 503 when the database is unreachable", async () => {
    vi.spyOn(userRepository, "setFollow").mockRejectedValue(
      new DatabaseConnectionException(new Error("connection refused")),
    );
    expect((await invoke()).status).toBe(503);
  });
});
