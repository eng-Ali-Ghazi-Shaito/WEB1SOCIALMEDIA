import { Resend } from "resend";

import { VERIFICATION_CODE_TTL_MINUTES } from "@/config/constants";
import { env } from "@/config/env";
import { ServiceException } from "@/util/exceptions/ServiceException";

export class EmailService {
  constructor(
    private readonly apiKey = env.RESEND_API_KEY,
    private readonly from = env.RESEND_FROM_EMAIL,
  ) {}

  assertConfigured(): void {
    this.getConfiguration();
  }

  private getConfiguration(): { apiKey: string; from: string } {
    if (!this.apiKey || !this.from) {
      throw new ServiceException("Resend email configuration is missing");
    }
    return { apiKey: this.apiKey, from: this.from };
  }

  async sendVerificationCode(email: string, code: string): Promise<void> {
    const { apiKey, from } = this.getConfiguration();
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to: [email],
      subject: "Your verification code",
      text: `Your verification code is ${code}. It expires in ${VERIFICATION_CODE_TTL_MINUTES} minutes.`,
      html: `<p>Your verification code is:</p><p style="font-size:24px;font-weight:bold;letter-spacing:6px">${code}</p><p>It expires in ${VERIFICATION_CODE_TTL_MINUTES} minutes. If you did not request this, ignore this email.</p>`,
    });

    if (error) {
      // Provider failures stay out of the HTTP response, which must not expose Resend internals.
      throw new ServiceException("Verification email delivery failed", error);
    }
  }
}

export const emailService = new EmailService();
