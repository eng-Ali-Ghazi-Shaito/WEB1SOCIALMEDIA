import type { z } from "zod";

import type {
  followBodySchema,
  profileQuerySchema,
  userKeyParamsSchema,
  userSearchQuerySchema,
} from "@/validations/user.schema";

// The body of API #7. The email is returned here and nowhere else (NFR-05).
export interface MyAccount {
  id: string;
  email: string;
  username: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: string;
  unreadNotifications: number;
  unreadConversations: number;
}


// El input ba3d ma Zod yfa7so w ynaddfo.
export type UserSearchQuery = z.infer<typeof userSearchQuerySchema>;

// User wa7ad bel lista. Ma fi email hon (NFR-05: el email bas bi #7).
export interface UserSearchResult {
  id: string;
  username: string;
  fullName: string;
  avatarUrl: string | null;
}

export type UserKeyParams = z.infer<typeof userKeyParamsSchema>;
export type ProfileQuery = z.infer<typeof profileQuerySchema>;

// Post wa7ad bel shabake. Bas el sura — el caption byotla3 bi safhet el post.
export interface ProfilePost {
  id: string;
  imageUrl: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  bio: string | null;
  avatarUrl: string | null;
  postCount: number;
  followerCount: number;
  followingCount: number;
  // null 3a profile-i ana: ma fiye etba3 7ale wala e7ke ma3 7ale.
  isFollowing: boolean | null;
  conversationId: string | null;
  posts: ProfilePost[];
  nextCursor: string | null;
}

export type FollowBody = z.infer<typeof followBodySchema>;

export interface FollowResult {
  following: boolean;
}
