import type { z } from "zod";

import type { createPostSchema, setPostLikeSchema } from "@/validations/post.schema";

export type SetPostLikeDto = z.infer<typeof setPostLikeSchema>;

export interface PostLikeState {
  liked: boolean;
  likeCount: number;
}

export interface PostRouteContext {
  params: Promise<{ id: string }>;
}

export interface PostDeletionTarget {
  id: string;
  authorId: string;
}

export interface DeletedPostImage {
  imageKey: string;
}

export type CreatePostDto = z.infer<typeof createPostSchema>;

// The part of a browser File the service needs: size first, so an oversized
// upload is rejected before its bytes are pulled into memory.
export interface UploadedImage {
  size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface CreatedPost {
  id: string;
  imageUrl: string;
  caption: string | null;
  createdAt: string;
  author: {
    id: string;
    username: string;
    fullName: string;
    avatarUrl: string | null;
  };
}
