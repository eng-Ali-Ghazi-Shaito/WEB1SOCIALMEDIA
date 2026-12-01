import type { z } from "zod";
import type { forgotPasswordSchema, resetPasswordSchema } from "@/validations/password-reset.schema";

export type ForgotPasswordDto = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordDto = z.infer<typeof resetPasswordSchema>;
export type PasswordResetResult = { message: string };
