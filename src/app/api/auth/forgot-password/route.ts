import { passwordResetController } from "@/controllers/password-reset.controller";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

export const POST = withErrorHandler(requireSameOrigin(passwordResetController.forgotPassword));
