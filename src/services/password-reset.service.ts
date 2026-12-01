import { argon2id, hash } from "argon2";

import { VERIFICATION_CODE_MAX_ATTEMPTS, VERIFICATION_CODE_RESEND_COOLDOWN_SECONDS } from "@/config/constants";
import { passwordResetRepository, type PasswordResetRepository } from "@/repositories/password-reset.repository";
import type { ForgotPasswordDto, PasswordResetResult, ResetPasswordDto } from "@/types/password-reset.types";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { authCodeService, type AuthCodeService } from "./auth-code.service";
import { emailService, type EmailService } from "./email.service";

const INVALID_CODE = "Invalid or expired reset code";

export class PasswordResetService {
  constructor(
    private readonly records: Pick<PasswordResetRepository,
      "issueCode" | "findLatestCode" | "incrementAttempt" | "consumeCodeAndResetPassword"> = passwordResetRepository,
    private readonly emails: Pick<EmailService, "assertConfigured" | "sendPasswordResetCode"> = emailService,
    private readonly codes: Pick<AuthCodeService, "issue" | "matches"> = authCodeService,
  ) {}

  async forgotPassword(dto: ForgotPasswordDto): Promise<PasswordResetResult> {
    this.emails.assertConfigured();
    const now = new Date();
    const { code, codeHash, expiresAt } = this.codes.issue("PASSWORD_RESET", dto.email, now);
    const cooldownBefore = new Date(now.getTime() - VERIFICATION_CODE_RESEND_COOLDOWN_SECONDS * 1000);
    const admitted = await this.records.issueCode(dto.email, codeHash, now, cooldownBefore, expiresAt);
    if (admitted) await this.emails.sendPasswordResetCode(dto.email, code);
    // Unknown, unverified, and cooldown-limited addresses receive the same response.
    return { message: "If this email belongs to a verified account, a reset code will be sent. You can request another code after one minute." };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<PasswordResetResult> {
    const reset = await this.records.findLatestCode(dto.email);
    const now = new Date();
    if (!reset || reset.usedAt || reset.expiresAt <= now || reset.attempts >= VERIFICATION_CODE_MAX_ATTEMPTS) {
      throw new BadRequestException(INVALID_CODE);
    }
    if (!this.codes.matches("PASSWORD_RESET", dto.email, dto.code, reset.codeHash)) {
      await this.records.incrementAttempt(reset.id, now, VERIFICATION_CODE_MAX_ATTEMPTS);
      throw new BadRequestException(INVALID_CODE);
    }

    // Keep the expensive hash outside the transaction; the repository rechecks the code atomically.
    const passwordHash = await hash(dto.newPassword, { type: argon2id });
    const consumed = await this.records.consumeCodeAndResetPassword(
      reset.userId, reset.id, passwordHash, VERIFICATION_CODE_MAX_ATTEMPTS,
    );
    if (!consumed) throw new BadRequestException(INVALID_CODE);
    // TRADE-OFF: existing stateless access tokens expire naturally; session revocation is a separate feature.
    return { message: "Password reset successfully. Log in with your new password." };
  }
}

export const passwordResetService = new PasswordResetService();
