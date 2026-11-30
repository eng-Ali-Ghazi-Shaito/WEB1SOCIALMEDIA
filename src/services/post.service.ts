import { randomUUID } from "node:crypto";

import {
  POST_CREATE_LIMIT,
  POST_IMAGE_MAX_BYTES,
  POST_WINDOW_MINUTES,
} from "@/config/constants";
import { postRepository, type PostRepository } from "@/repositories/post.repository";
import type {
  CreatedPost,
  CreatePostDto,
  DeletedPostImage,
  UploadedImage,
} from "@/types/post.types";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { ForbiddenException } from "@/util/exceptions/http/ForbiddenException";
import { HttpException } from "@/util/exceptions/http/HttpException";
import { NotFoundException } from "@/util/exceptions/http/NotFoundException";
import { ServiceUnavailableException } from "@/util/exceptions/http/ServiceUnavailableException";
import { TooManyRequestsException } from "@/util/exceptions/http/TooManyRequestsException";
import { RecordNotFoundException } from "@/util/exceptions/repositoryExceptions";
import { logger } from "@/util/logger";
import { imageStorageService, type ImageStorageService } from "./image-storage.service";

// The first bytes decide the type: a .jpg name proves nothing, and the PRD rejects
// a file whose extension was renamed (section 10).
const IMAGE_KINDS = [
  {
    contentType: "image/jpeg",
    extension: "jpg",
    matches: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    contentType: "image/png",
    extension: "png",
    matches: (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  {
    contentType: "image/webp",
    extension: "webp",
    matches: (b: Uint8Array) =>
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
] as const;

export class PostService {
  constructor(
    private readonly posts: Pick<
      PostRepository,
      "findDeletionTarget" | "deleteOwnedPost" | "createPost"
    > = postRepository,
    private readonly images: Pick<ImageStorageService, "deleteImage" | "uploadImage"> = imageStorageService,
    private readonly log: Pick<typeof logger, "error"> = logger,
  ) {}

  async deletePost(postId: string, userId: string): Promise<void> {
    let image: DeletedPostImage;
    try {
      const post = await this.posts.findDeletionTarget(postId);
      if (!post) throw new NotFoundException("Post not found");
      if (post.authorId.toLowerCase() !== userId.toLowerCase()) {
        throw new ForbiddenException("You can only delete your own posts");
      }
      image = await this.posts.deleteOwnedPost(postId, userId);
    } catch (error) {
      if (error instanceof RecordNotFoundException) {
        throw new NotFoundException("Post not found");
      }
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }

    // The database deletion is committed before contacting external storage.
    try {
      await this.images.deleteImage(image.imageKey);
    } catch {
      // Provider errors can contain credentials. Log only the identifiers needed for cleanup.
      this.log.error(`Image cleanup required ${JSON.stringify({ postId, imageKey: image.imageKey })}`);
    }
  }
  async createPost(
    authorId: string,
    image: UploadedImage,
    { caption }: CreatePostDto,
  ): Promise<CreatedPost> {
    if (image.size > POST_IMAGE_MAX_BYTES) {
      throw new HttpException(413, "PAYLOAD_TOO_LARGE", "The image must be 5 MB or smaller");
    }

    const bytes = new Uint8Array(await image.arrayBuffer());
    const kind = IMAGE_KINDS.find((candidate) => candidate.matches(bytes));
    if (!kind) {
      throw new HttpException(415, "UNSUPPORTED_MEDIA_TYPE", "The image must be JPEG, PNG or WebP");
    }

    // A fresh UUID per file: two uploads of the same photo never overwrite each other.
    const key = `${authorId}/${randomUUID()}.${kind.extension}`;
    const stored = await this.images.uploadImage(key, bytes, kind.contentType);

    try {
      // Spaces only is stored as null, so "no caption" has one representation (PRD section 10).
      const post = await this.posts.createPost(
        authorId,
        stored.imageUrl,
        stored.imageKey,
        caption && caption.length > 0 ? caption : null,
        POST_CREATE_LIMIT,
        POST_WINDOW_MINUTES,
      );
      // Thrown inside the try, so the catch below removes the image that was just stored.
      if (post === "rate-limited") {
        throw new TooManyRequestsException(`You can create up to ${POST_CREATE_LIMIT} posts per hour`);
      }
      return { ...post, createdAt: post.createdAt.toISOString() };
    } catch (error) {
      // The file landed but the row did not: remove it, or the bucket keeps an orphan.
      await this.images.deleteImage(stored.imageKey).catch(() => {
        this.log.error(`Image cleanup required ${JSON.stringify({ imageKey: stored.imageKey })}`);
      });
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }
}

export const postService = new PostService();
