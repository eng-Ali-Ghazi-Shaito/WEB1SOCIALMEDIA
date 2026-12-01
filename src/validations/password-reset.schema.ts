import { z } from "zod";

import { resendCodeSchema, signupSchema, verifyEmailSchema } from "./auth.schema";

export const forgotPasswordSchema = resendCodeSchema;

export const resetPasswordSchema = z.strictObject({
  email: forgotPasswordSchema.shape.email,
  code: verifyEmailSchema.shape.code,
  newPassword: signupSchema.shape.password,
});
