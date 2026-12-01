import { createHmac } from "node:crypto";
import { verify } from "argon2";
import { describe, expect, it, vi } from "vitest";

import { VERIFICATION_CODE_MAX_ATTEMPTS } from "@/config/constants";
import type { PasswordResetRepository, PendingPasswordReset } from "@/repositories/password-reset.repository";
import { AuthCodeService } from "./auth-code.service";
import { PasswordResetService } from "./password-reset.service";

const email = "member@example.com";
const secret = "test-code-secret-with-at-least-32-characters";
const codes = new AuthCodeService(secret);
const newPassword = " New secure password 42! ";

function setup() {
  const issued = codes.issue("PASSWORD_RESET", email, new Date());
  const reset: PendingPasswordReset = {
    id: "code-id", userId: "user-id", codeHash: issued.codeHash,
    attempts: 0, expiresAt: issued.expiresAt, usedAt: null,
  };
  const records = {
    issueCode: vi.fn<PasswordResetRepository["issueCode"]>().mockResolvedValue(true),
    findLatestCode: vi.fn<PasswordResetRepository["findLatestCode"]>().mockImplementation(async () => ({ ...reset })),
    incrementAttempt: vi.fn<PasswordResetRepository["incrementAttempt"]>().mockImplementation(async () => {
      if (reset.usedAt || reset.expiresAt <= new Date() || reset.attempts >= VERIFICATION_CODE_MAX_ATTEMPTS) return false;
      reset.attempts += 1;
      return true;
    }),
    consumeCodeAndResetPassword: vi.fn<PasswordResetRepository["consumeCodeAndResetPassword"]>().mockImplementation(async () => {
      if (reset.usedAt || reset.expiresAt <= new Date() || reset.attempts >= VERIFICATION_CODE_MAX_ATTEMPTS) return false;
      reset.usedAt = new Date();
      return true;
    }),
  };
  const emails = { assertConfigured: vi.fn(), sendPasswordResetCode: vi.fn().mockResolvedValue(undefined) };
  return { reset, records, emails, dto: { email, code: issued.code, newPassword }, service: new PasswordResetService(records, emails, codes) };
}

describe("shared verification codes", () => {
  it("preserves signup's HMAC format and binds codes to purpose and email", () => {
    const issued = codes.issue("EMAIL_VERIFY", email, new Date());
    expect(issued.code).toMatch(/^\d{6}$/);
    expect(issued.codeHash).toBe(createHmac("sha256", secret).update(`EMAIL_VERIFY:${email}:${issued.code}`).digest("hex"));
    expect(codes.matches("EMAIL_VERIFY", email, issued.code, issued.codeHash)).toBe(true);
    expect(codes.matches("PASSWORD_RESET", email, issued.code, issued.codeHash)).toBe(false);
    expect(codes.matches("EMAIL_VERIFY", "other@example.com", issued.code, issued.codeHash)).toBe(false);
    expect(codes.matches("EMAIL_VERIFY", email, issued.code, "invalid")).toBe(false);
  });
});

describe("password recovery", () => {
  it("stores only a hash, sends a six-digit code, and uses the signup expiry and cooldown", async () => {
    const { records, emails, service } = setup();
    const response = await service.forgotPassword({ email });
    const [storedEmail, codeHash, now, cooldownBefore, expiresAt] = records.issueCode.mock.calls[0];
    const [recipient, code] = emails.sendPasswordResetCode.mock.calls[0];
    expect(storedEmail).toBe(email);
    expect(recipient).toBe(email);
    expect(code).toMatch(/^\d{6}$/);
    expect(codes.matches("PASSWORD_RESET", email, code, codeHash)).toBe(true);
    expect(expiresAt.getTime() - now.getTime()).toBe(10 * 60 * 1000);
    expect(now.getTime() - cooldownBefore.getTime()).toBe(60 * 1000);
    expect(Object.keys(response)).toEqual(["message"]);
    expect(JSON.stringify(response)).not.toContain(code);
  });

  it("returns the same message without sending mail when issuance is denied", async () => {
    const { records, emails, service } = setup();
    const sent = await service.forgotPassword({ email });
    emails.sendPasswordResetCode.mockClear();
    records.issueCode.mockResolvedValue(false);
    expect(await service.forgotPassword({ email })).toEqual(sent);
    expect(emails.sendPasswordResetCode).not.toHaveBeenCalled();
  });

  it("checks mail configuration before writing and propagates delivery failure", async () => {
    const { records, emails, service } = setup();
    emails.assertConfigured.mockImplementationOnce(() => { throw new Error("missing config"); });
    await expect(service.forgotPassword({ email })).rejects.toThrow("missing config");
    expect(records.issueCode).not.toHaveBeenCalled();
    emails.sendPasswordResetCode.mockRejectedValueOnce(new Error("delivery failed"));
    await expect(service.forgotPassword({ email })).rejects.toThrow("delivery failed");
  });

  it("hashes the new password with Argon2id without trimming it, and rejects reuse", async () => {
    const { records, service, dto } = setup();
    await expect(service.resetPassword(dto)).resolves.toEqual({ message: "Password reset successfully. Log in with your new password." });
    const [, , passwordHash] = records.consumeCodeAndResetPassword.mock.calls[0];
    expect(passwordHash).toMatch(/^\$argon2id\$/);
    expect(await verify(passwordHash, newPassword)).toBe(true);
    expect(await verify(passwordHash, newPassword.trim())).toBe(false);
    await expect(service.resetPassword(dto)).rejects.toThrow("Invalid or expired reset code");
    expect(records.consumeCodeAndResetPassword).toHaveBeenCalledTimes(1);
  });

  it.each(["expired", "used", "exhausted", "missing"])("rejects a %s code without changing a password", async (state) => {
    const { reset, records, service, dto } = setup();
    if (state === "expired") reset.expiresAt = new Date(0);
    if (state === "used") reset.usedAt = new Date();
    if (state === "exhausted") reset.attempts = VERIFICATION_CODE_MAX_ATTEMPTS;
    if (state === "missing") records.findLatestCode.mockResolvedValue(null);
    await expect(service.resetPassword(dto)).rejects.toThrow("Invalid or expired reset code");
    expect(records.consumeCodeAndResetPassword).not.toHaveBeenCalled();
  });

  it("locks out after five wrong guesses, including a subsequent correct code", async () => {
    const { reset, records, service, dto } = setup();
    const wrong = dto.code === "000000" ? "111111" : "000000";
    for (let attempt = 0; attempt < VERIFICATION_CODE_MAX_ATTEMPTS; attempt++) {
      await expect(service.resetPassword({ ...dto, code: wrong })).rejects.toThrow("Invalid or expired reset code");
    }
    expect(reset.attempts).toBe(VERIFICATION_CODE_MAX_ATTEMPTS);
    await expect(service.resetPassword(dto)).rejects.toThrow("Invalid or expired reset code");
    expect(records.consumeCodeAndResetPassword).not.toHaveBeenCalled();
  });

  it("allows only one simultaneous request to consume the code", async () => {
    const { service, dto } = setup();
    const results = await Promise.allSettled([service.resetPassword(dto), service.resetPassword(dto)]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  });

  it("rejects a code replaced or expired while the password was being hashed", async () => {
    const { records, service, dto } = setup();
    records.consumeCodeAndResetPassword.mockResolvedValue(false);
    await expect(service.resetPassword(dto)).rejects.toThrow("Invalid or expired reset code");
  });
});
