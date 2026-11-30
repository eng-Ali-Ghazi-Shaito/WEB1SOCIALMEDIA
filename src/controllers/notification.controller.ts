import { NextResponse } from "next/server";

import { notificationFeedService, type NotificationFeedService } from "@/services/notification-feed.service";
import type { AuthRequest } from "@/types/auth.types";

import { readPageQuery } from "./read-page-query";

export class NotificationController {
  constructor(private readonly notifications: Pick<NotificationFeedService, "listNotifications"> = notificationFeedService) {}

  listNotifications = async (req: AuthRequest): Promise<NextResponse> => {
    const query = readPageQuery(req.nextUrl.searchParams);
    const result = await this.notifications.listNotifications(req.userId, query);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  };
}

export const notificationController = new NotificationController();
