import { authController } from "@/controllers/auth.controller";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

// Resending verification codes changes auth state and contacts an external provider; reject cross-site requests.
export const POST = withErrorHandler(requireSameOrigin(authController.resendVerificationCode));
