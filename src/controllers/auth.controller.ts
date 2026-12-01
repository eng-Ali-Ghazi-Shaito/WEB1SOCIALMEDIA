import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_TOKEN_COOKIE, accessTokenCookieOptions } from "@/config/cookie.config";

import {
  authenticationService,
  type AuthenticationService,
} from "@/services/Authentication.service";
import type { AuthRequest } from "@/types/auth.types";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import {
  loginSchema,
  resendCodeSchema,
  signupSchema,
  verifyEmailSchema,
} from "@/validations/auth.schema";
import { toFieldErrors } from "@/validations/common";

async function readJson(req: NextRequest): Promise<unknown> {
  try {
    //remember the req contains header , body  , cookies , method , url , josn-> the body )
    return await req.json();
  } catch {
    throw new BadRequestException("Request body must be valid JSON");
  }
}

export class AuthController {
  constructor(
    //dependancy injection.
    // authenticationService is the instance from the AuthenticationService.
    //Low coupling: less dependent and makes software easier to maintain, test, and modify.
    //it is not a smaller object it only says can only user login and logout when we write auth.login or auth.logout
    private readonly auth: Pick<
      AuthenticationService,
      "login" | "signup" | "verifyEmail" | "resendVerificationCode" | "logout"
    > = authenticationService,
  ) {}

  signup = async (req: NextRequest): Promise<NextResponse> => {
    const parsed = signupSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    }
    const result = await this.auth.signup(parsed.data);
    const response = NextResponse.json(result, { status: 202 });
    return response;
  };

  verifyEmail = async (req: NextRequest): Promise<NextResponse> => {
    const parsed = verifyEmailSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    }
    const { accessToken, expiresIn, user } = await this.auth.verifyEmail(parsed.data);
    const response = NextResponse.json({ user, expiresIn }, { status: 200 });
    response.cookies.set(ACCESS_TOKEN_COOKIE, accessToken, accessTokenCookieOptions());
    return response;
  };

  resendVerificationCode = async (req: NextRequest): Promise<NextResponse> => {
    const parsed = resendCodeSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    }
    const result = await this.auth.resendVerificationCode(parsed.data);
    return NextResponse.json(result, { status: 202 });
  };

  login = async (req: NextRequest): Promise<NextResponse> => {
    //
    const parsed = loginSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      throw new BadRequestException("Invalid request body", toFieldErrors(parsed.error));
    }
    //user is object including id , username , full name.
    const clientIp = req.headers.get("x-real-ip")?.trim() || "unknown";
    const { accessToken, expiresIn, user } = await this.auth.login(parsed.data, clientIp);
    const response = NextResponse.json({ user, expiresIn }, { status: 200 });
    //function takes three parameters name of cookie , access token generated from service layer , rules for cookie such as httponly....
    response.cookies.set(ACCESS_TOKEN_COOKIE, accessToken, accessTokenCookieOptions());
    return response  
  };

  logout = async (req: AuthRequest): Promise<NextResponse> => {
    await this.auth.logout(req.userId);
    // Not NextResponse.json: a 204 response must have no body.
    const response = new NextResponse(null, { status: 204 });
    response.cookies.set(ACCESS_TOKEN_COOKIE, "", { ...accessTokenCookieOptions(), maxAge: 0 });
    return response;
  };
}

export const authController = new AuthController();
