import { authController } from "@/controllers/auth.controller";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

// Signup triggers account creation and email delivery, so cross-site pages must not trigger it.
export const POST = withErrorHandler(requireSameOrigin(authController.signup));
