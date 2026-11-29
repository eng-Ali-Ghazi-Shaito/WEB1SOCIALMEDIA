import { userController } from "@/controllers/user.controller";
import { authenticate } from "@/middleware/auth";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

// PUT changes state, so it also passes the same-origin (CSRF) check.
export const PUT = withErrorHandler(
  requireSameOrigin(authenticate(userController.setFollow)),
);
