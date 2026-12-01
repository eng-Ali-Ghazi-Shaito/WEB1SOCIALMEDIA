import { afterEach, expect, it, vi } from "vitest";
import { apiRequest } from "./api-client";

afterEach(() => vi.unstubAllGlobals());

it("preserves multipart boundaries for image uploads", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ id: "post" }));
  vi.stubGlobal("fetch", fetch);
  const body = new FormData();
  body.append("image", new Blob(["photo"]), "test.png");
  await apiRequest("/api/posts", { method: "POST", body });
  const options = fetch.mock.calls[0][1];
  expect(options.body).toBe(body);
  expect(new Headers(options.headers).has("content-type")).toBe(false);
});

it("shows specific signup field errors when the address is already registered", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    error: { message: "Conflict", fields: { email: ["Email already taken"] } },
  }, { status: 409 })));
  await expect(apiRequest("/api/auth/signup")).rejects.toMatchObject({ status: 409, message: "email: Email already taken" });
});

it("handles an empty successful logout response", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
  await expect(apiRequest("/api/auth/logout", { method: "POST" })).resolves.toBeUndefined();
});

it("reports the HTTP status when the hosting provider returns HTML", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("Bad Gateway", { status: 502 })));
  await expect(apiRequest("/api/feed")).rejects.toMatchObject({ status: 502, message: "Request failed (502)" });
});
