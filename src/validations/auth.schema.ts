import { z } from "zod";

import {
  FULL_NAME_MAX_LENGTH,
  IDENTIFIER_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  VERIFICATION_CODE_LENGTH,
} from "@/config/constants";
import { safeString } from "./common";

export const signupSchema = z.strictObject({
  email: safeString().trim().toLowerCase().max(IDENTIFIER_MAX_LENGTH).pipe(z.email()),
  // Match the database CHECK constraint so invalid names fail before reaching PostgreSQL.
  username: safeString()
    .trim()
    .toLowerCase()
    .min(1)
    .max(USERNAME_MAX_LENGTH)
    .regex(/^[a-z0-9._]+$/, "Use lowercase letters, numbers, dots, or underscores")
    .refine(
      (value) => !value.startsWith(".") && !value.endsWith(".") && !value.includes(".."),
      "Username cannot start or end with a dot or contain consecutive dots",
    ),
  fullName: safeString().trim().min(1).max(FULL_NAME_MAX_LENGTH),
  // Passwords are never trimmed because spaces are valid password characters.
  password: safeString().min(8).max(PASSWORD_MAX_LENGTH),
});

export const verifyEmailSchema = z.strictObject({
  email: safeString().trim().toLowerCase().max(IDENTIFIER_MAX_LENGTH).pipe(z.email()),
  code: safeString().regex(new RegExp(`^\\d{${VERIFICATION_CODE_LENGTH}}$`), "Enter the six-digit verification code"),
});

export const resendCodeSchema = z.strictObject({
  email: safeString().trim().toLowerCase().max(IDENTIFIER_MAX_LENGTH).pipe(z.email()),
});

export const loginSchema = z.strictObject({
  // Trim comes first so "   " fails min(1). Lowercase because emails and
  // usernames are stored lowercase.
  identifier: safeString().trim().toLowerCase().min(1).max(IDENTIFIER_MAX_LENGTH),
  // Never trimmed: spaces are part of a password.
  password: safeString().min(8).max(PASSWORD_MAX_LENGTH),
});
