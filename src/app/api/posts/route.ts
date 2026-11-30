import { postController } from "@/controllers/post.controller";
import { authenticate } from "@/middleware/auth";
import { withErrorHandler } from "@/middleware/errorHandler";
import { requireSameOrigin } from "@/middleware/sameOrigin";

// POST changes state, so it also passes the same-origin (CSRF) check.
export const POST = withErrorHandler(
  requireSameOrigin(authenticate(postController.createPost)),
);
