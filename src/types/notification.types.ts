import type { NotificationEventPayload } from "./websockets";

export interface NotificationListItem extends NotificationEventPayload {
  read: boolean;
}

export interface NotificationPage {
  notifications: NotificationListItem[];
  nextCursor: string | null;
}
