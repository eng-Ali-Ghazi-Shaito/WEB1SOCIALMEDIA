import type { JWTPayload } from "jose";
import type { NextRequest } from "next/server";
import type { z } from "zod";

import type {
  loginSchema,
  resendCodeSchema,
  signupSchema,
  verifyEmailSchema,
} from "@/validations/auth.schema";

export interface TokenPayload extends JWTPayload {
  userId: string;
}

export interface AuthRequest extends NextRequest {
  userId: string;
}

export type LoginDto = z.infer<typeof loginSchema>;
export type SignupDto = z.infer<typeof signupSchema>;
export type VerifyEmailDto = z.infer<typeof verifyEmailSchema>;
export type ResendCodeDto = z.infer<typeof resendCodeSchema>;

export interface LoginResult {
  accessToken: string;
  expiresIn: string;
  user: {
    id: string;
    username: string;
    fullName: string;
  };
}

export interface SignupResult {
  message: string;
}

export type VerifyEmailResult = LoginResult;
