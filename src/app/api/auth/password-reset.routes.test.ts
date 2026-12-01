import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_TOKEN_COOKIE } from "@/config/cookie.config";
import { env } from "@/config/env";
import { passwordResetService } from "@/services/password-reset.service";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { logger } from "@/util/logger";
import { POST as forgot } from "./forgot-password/route";
import { POST as reset } from "./reset-password/route";

const payload = { email: "member@example.com", code: "012345", newPassword: " New password 123! " };

function request(path: string, body: unknown, origin = new URL(env.APP_URL).origin) {
  return new NextRequest(new URL(`/api/auth/${path}`, env.APP_URL), {
    method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.spyOn(passwordResetService, "forgotPassword").mockResolvedValue({ message: "If eligible, a code will be sent." });
  vi.spyOn(passwordResetService, "resetPassword").mockResolvedValue({ message: "Password reset successfully." });
});
afterEach(() => vi.restoreAllMocks());

describe("password reset routes", () => {
  it("accepts a normalized email without requiring authentication", async () => {
    const response = await forgot(request("forgot-password", { email: " MEMBER@EXAMPLE.COM " }), undefined);
    expect(response.status).toBe(202);
    expect(passwordResetService.forgotPassword).toHaveBeenCalledWith({ email: payload.email });
    expect(await response.json()).toEqual({ message: "If eligible, a code will be sent." });
  });

  it("passes the leading-zero code and untrimmed password through, then clears the local access cookie", async () => {
    const response = await reset(request("reset-password", payload), undefined);
    expect(response.status).toBe(200);
    expect(passwordResetService.resetPassword).toHaveBeenCalledWith(payload);
    expect(response.headers.get("set-cookie")).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await response.json()).toEqual({ message: "Password reset successfully." });
  });

  it.each([
    {}, { email: "invalid" }, { email: "member\u0000@example.com" }, { email: payload.email, code: "123456" },
  ])("rejects invalid forgot-password input %j", async (body) => {
    expect((await forgot(request("forgot-password", body), undefined)).status).toBe(400);
    expect(passwordResetService.forgotPassword).not.toHaveBeenCalled();
  });

  it.each([
    { ...payload, code: "12345" }, { ...payload, code: 123456 }, { ...payload, code: "12345\u0000" },
    { ...payload, newPassword: "short" }, { ...payload, newPassword: "a".repeat(129) },
    { ...payload, newPassword: "long\u0000password" }, { ...payload, extra: true },
  ])("rejects invalid reset input %j", async (body) => {
    expect((await reset(request("reset-password", body), undefined)).status).toBe(400);
    expect(passwordResetService.resetPassword).not.toHaveBeenCalled();
  });

  it("blocks cross-site requests for both endpoints", async () => {
    expect((await forgot(request("forgot-password", { email: payload.email }, "https://evil.example"), undefined)).status).toBe(403);
    expect((await reset(request("reset-password", payload, "https://evil.example"), undefined)).status).toBe(403);
    expect(passwordResetService.forgotPassword).not.toHaveBeenCalled();
    expect(passwordResetService.resetPassword).not.toHaveBeenCalled();
  });

  it("rejects malformed JSON before invoking the service", async () => {
    const req = new NextRequest(new URL("/api/auth/reset-password", env.APP_URL), { method: "POST", body: "{" });
    expect((await reset(req, undefined)).status).toBe(400);
    expect(passwordResetService.resetPassword).not.toHaveBeenCalled();
  });

  it("returns a generic code error without clearing the cookie on failure", async () => {
    vi.mocked(passwordResetService.resetPassword).mockRejectedValue(new BadRequestException("Invalid or expired reset code"));
    const response = await reset(request("reset-password", payload), undefined);
    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await response.json()).toMatchObject({ error: { message: "Invalid or expired reset code" } });
  });

  it("does not expose provider or database failure details", async () => {
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
    vi.mocked(passwordResetService.forgotPassword).mockRejectedValue(new Error("private provider details"));
    const response = await forgot(request("forgot-password", { email: payload.email }), undefined);
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "Internal server error" } });
  });
});
