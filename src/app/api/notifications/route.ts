import { notificationController } from "@/controllers/notification.controller";
import { authenticate } from "@/middleware/auth";
import { withErrorHandler } from "@/middleware/errorHandler";

export const GET = withErrorHandler(authenticate(notificationController.listNotifications));
