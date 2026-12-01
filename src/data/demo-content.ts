export interface DemoUser {
  id?: string;
  username: string;
  fullName: string;
  avatarUrl: string;
  bio: string;
  followers: number;
  following: number;
}

export interface DemoPost {
  id: string;
  author: DemoUser;
  imageUrl: string;
  caption: string;
  likes: number;
  liked: boolean;
  timeLabel: string;
}

export interface DemoMessage {
  id: string;
  senderUsername: string;
  body: string;
  timeLabel: string;
  createdAt: string;
  seen: boolean;
}

export interface DemoNotification {
  id: string;
  actor: DemoUser;
  kind: "follow" | "like";
  postImage?: string;
  timeLabel: string;
  createdAt: string;
  read: boolean;
}
