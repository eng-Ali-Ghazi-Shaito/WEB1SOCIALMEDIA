import { NextRequest } from "next/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CAPTION_MAX_LENGTH,
  POST_CREATE_LIMIT,
  POST_IMAGE_MAX_BYTES,
  POST_WINDOW_MINUTES,
} from "@/config/constants";
import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { postRepository } from "@/repositories/post.repository";
import { authenticationService } from "@/services/Authentication.service";
import { imageStorageService } from "@/services/image-storage.service";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { POST } from "./route";

const AUTHOR_ID = "11111111-aaaa-4111-8111-111111111111";
const POST_ID = "22222222-bbbb-4222-8222-222222222222";
const CREATED_AT = new Date("2026-11-01T12:30:00.123Z");
const IMAGE_URL = "https://test.supabase.co/storage/v1/object/public/posts/a.jpg";
let accessToken: string;

// Real JPEG magic bytes: the service reads these, not the file name.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0, 0, 0, 0, 0]);

const ROW = {
  id: POST_ID,
  imageUrl: IMAGE_URL,
  caption: "hello",
  createdAt: CREATED_AT,
  author: { id: AUTHOR_ID, username: "ali_test", fullName: "Ali Test", avatarUrl: null },
};

function invoke(
  options: { bytes?: Uint8Array; noImage?: boolean; caption?: string } = {},
  token: string | null = accessToken,
  origin?: string,
) {
  const form = new FormData();
  if (!options.noImage) {
    const bytes = options.bytes ?? JPEG;
    form.append("image", new Blob([bytes.buffer as ArrayBuffer]), "photo.jpg");
  }
  if (options.caption !== undefined) form.append("caption", options.caption);

  const headers: Record<string, string> = {};
  if (token) headers.cookie = `${ACCESS_TOKEN_COOKIE}=${token}`;
  if (origin) headers.origin = origin;

  const request = new NextRequest("http://localhost:3000/api/posts", {
    method: "POST",
    headers,
    body: form,
  });
  return POST(request, undefined);
}

beforeAll(async () => {
  accessToken = await authenticationService.generateToken(AUTHOR_ID);
});

beforeEach(() => {
  vi.spyOn(imageStorageService, "uploadImage").mockResolvedValue({
    imageUrl: IMAGE_URL,
    imageKey: "key.jpg",
  });
  vi.spyOn(imageStorageService, "deleteImage").mockResolvedValue(undefined);
  vi.spyOn(postRepository, "createPost").mockResolvedValue(ROW);
});

afterEach(() => vi.restoreAllMocks());

describe("POST /api/posts", () => {
  it("stores the image and creates the post", async () => {
    const response = await invoke({ caption: "hello" });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ ...ROW, createdAt: CREATED_AT.toISOString() });
    expect(imageStorageService.uploadImage).toHaveBeenCalledOnce();
    expect(postRepository.createPost).toHaveBeenCalledWith(
      AUTHOR_ID, IMAGE_URL, "key.jpg", "hello", POST_CREATE_LIMIT, POST_WINDOW_MINUTES,
    );
  });

  it("stores a whitespace-only caption as null", async () => {
    await invoke({ caption: "   " });
    expect(postRepository.createPost).toHaveBeenCalledWith(
      AUTHOR_ID, IMAGE_URL, "key.jpg", null, POST_CREATE_LIMIT, POST_WINDOW_MINUTES,
    );
  });

  it("rejects a request with no image", async () => {
    expect((await invoke({ noImage: true })).status).toBe(400);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects a caption over the limit", async () => {
    const response = await invoke({ caption: "a".repeat(CAPTION_MAX_LENGTH + 1) });
    expect(response.status).toBe(400);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects an image over 5 MB before reading it", async () => {
    const response = await invoke({ bytes: new Uint8Array(POST_IMAGE_MAX_BYTES + 1) });
    expect(response.status).toBe(413);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });

  it("rejects a file that is not an image, whatever it is named", async () => {
    const response = await invoke({ bytes: PDF });
    expect(response.status).toBe(415);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });

  it("removes the uploaded image when the database insert fails", async () => {
    vi.spyOn(postRepository, "createPost").mockRejectedValue(new Error("insert failed"));

    expect((await invoke()).status).toBe(500);
    expect(imageStorageService.deleteImage).toHaveBeenCalledWith("key.jpg");
  });

  it("answers 429 once the hourly post limit is spent, and keeps no orphan image", async () => {
    vi.spyOn(postRepository, "createPost").mockResolvedValue("rate-limited");

    const response = await invoke();

    expect(response.status).toBe(429);
    expect((await response.json()).error.code).toBe("TOO_MANY_REQUESTS");
    expect(imageStorageService.deleteImage).toHaveBeenCalledWith("key.jpg");
  });

  it("answers 503 when the database is unreachable", async () => {
    vi.spyOn(postRepository, "createPost").mockRejectedValue(
      new DatabaseConnectionException(new Error("connection refused")),
    );
    expect((await invoke()).status).toBe(503);
  });

  it.each([null, "invalid-token"])("requires a valid access cookie (%s)", async (token) => {
    expect((await invoke({}, token)).status).toBe(401);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });

  it("blocks a cross-site request", async () => {
    const response = await invoke({}, accessToken, "https://evil.com");
    expect(response.status).toBe(403);
    expect(imageStorageService.uploadImage).not.toHaveBeenCalled();
  });
});
