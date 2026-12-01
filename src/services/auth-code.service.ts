import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

import { authConfig } from "@/config/auth.config";
import { VERIFICATION_CODE_LENGTH, VERIFICATION_CODE_TTL_MINUTES } from "@/config/constants";

type CodePurpose = "EMAIL_VERIFY" | "PASSWORD_RESET";

export class AuthCodeService {
  constructor(private readonly secret = authConfig.codeHmacSecret) {}

  issue(purpose: CodePurpose, email: string, now: Date) {
    const code = randomInt(0, 10 ** VERIFICATION_CODE_LENGTH)
      .toString().padStart(VERIFICATION_CODE_LENGTH, "0");
    return {
      code,
      codeHash: this.hash(purpose, email, code),
      expiresAt: new Date(now.getTime() + VERIFICATION_CODE_TTL_MINUTES * 60 * 1000),
    };
  }

  matches(purpose: CodePurpose, email: string, code: string, codeHash: string): boolean {
    const expected = Buffer.from(codeHash, "hex");
    const supplied = Buffer.from(this.hash(purpose, email, code), "hex");
    return expected.length === supplied.length && timingSafeEqual(expected, supplied);
  }

  private hash(purpose: CodePurpose, email: string, code: string): string {
    // Binding both purpose and address prevents reuse across accounts or verification flows.
    return createHmac("sha256", this.secret).update(`${purpose}:${email}:${code}`).digest("hex");
  }
}

export const authCodeService = new AuthCodeService();
