import { NextResponse, type NextRequest } from "next/server";

import { ACCESS_TOKEN_COOKIE, accessTokenCookieOptions } from "@/config/cookie.config";
import { passwordResetService, type PasswordResetService } from "@/services/password-reset.service";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { readJsonBody } from "@/util/readJsonBody";
import { toFieldErrors } from "@/validations/common";
import { forgotPasswordSchema, resetPasswordSchema } from "@/validations/password-reset.schema";

export class PasswordResetController {
  constructor(private readonly resets: Pick<PasswordResetService, "forgotPassword" | "resetPassword"> = passwordResetService) {}

  forgotPassword = async (req: NextRequest): Promise<NextResponse> => {
    const parsed = forgotPasswordSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    return NextResponse.json(await this.resets.forgotPassword(parsed.data), { status: 202 });
  };

  resetPassword = async (req: NextRequest): Promise<NextResponse> => {
    const parsed = resetPasswordSchema.safeParse(await readJsonBody(req));
    if (!parsed.success) throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    const response = NextResponse.json(await this.resets.resetPassword(parsed.data));
    response.cookies.set(ACCESS_TOKEN_COOKIE, "", { ...accessTokenCookieOptions(), maxAge: 0 });
    return response;
  };
}

export const passwordResetController = new PasswordResetController();
