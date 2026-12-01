import { authController } from "@/controllers/auth.controller";
import { authenticate } from "@/middleware/auth";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

export const POST = withErrorHandler(requireSameOrigin(authenticate(authController.logout)));
