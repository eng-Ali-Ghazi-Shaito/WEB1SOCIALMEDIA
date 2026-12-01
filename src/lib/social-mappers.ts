import type { DemoPost, DemoNotification } from "@/data/demo-content";
import type { FeedPage } from "@/types/feed.types";
import type { NotificationPage } from "@/types/notification.types";
import type { ConversationPage } from "@/types/conversation.types";

export const timeLabel = (date: string) => new Intl.DateTimeFormat("en", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
}).format(new Date(date));

export const feedItems = (page: FeedPage): DemoPost[] => page.posts.map((post) => ({
  id: post.id, imageUrl: post.imageUrl, caption: post.caption ?? "",
  likes: post.likeCount, liked: post.likedByMe, timeLabel: timeLabel(post.createdAt),
  author: { ...post.author, avatarUrl: post.author.avatarUrl ?? "", bio: "", followers: 0, following: 0 },
}));

export const notificationItems = (page: NotificationPage): DemoNotification[] => page.notifications.map((item) => ({
  id: item.id, kind: item.type === "LIKE" ? "like" : "follow",
  createdAt: item.createdAt, timeLabel: timeLabel(item.createdAt), read: item.read,
  postImage: item.post?.imageUrl,
  actor: { ...item.actor, fullName: item.actor.username, avatarUrl: item.actor.avatarUrl ?? "", bio: "", followers: 0, following: 0 },
}));

export const conversationItems = (page: ConversationPage) => page.conversations;
