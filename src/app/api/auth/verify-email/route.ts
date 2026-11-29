import { authController } from "@/controllers/auth.controller";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

// Verification changes account state and sets a cookie, so only same-origin browser requests may submit it.
export const POST = withErrorHandler(requireSameOrigin(authController.verifyEmail));
