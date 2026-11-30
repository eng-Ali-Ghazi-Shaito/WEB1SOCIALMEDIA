import { NextResponse } from "next/server";
import { z } from "zod";

import { postService, type PostService } from "@/services/post.service";
import type { AuthRequest } from "@/types/auth.types";
import type { PostRouteContext } from "@/types/post.types";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import { createPostSchema, postIdParamsSchema } from "@/validations/post.schema";

export class PostController {
  constructor(private readonly posts: Pick<PostService, "deletePost" | "createPost"> = postService) {}

  deletePost = async (req: AuthRequest, context: PostRouteContext): Promise<NextResponse> => {
    const parsed = postIdParamsSchema.safeParse(await context.params);
    if (!parsed.success) {
      throw new BadRequestException("Invalid post ID", z.flattenError(parsed.error).fieldErrors);
    }
    await this.posts.deletePost(parsed.data.id, req.userId);
    return new NextResponse(null, { status: 204 });
  };
  createPost = async (req: AuthRequest): Promise<NextResponse> => {
    let form: FormData;
    try {
      // multipart, not JSON: an image is binary and would have to be re-encoded otherwise.
      form = await req.formData();
    } catch {
      throw new BadRequestException("Request body must be multipart/form-data");
    }

    const image = form.get("image");
    if (typeof image === "string" || image === null || image.size === 0) {
      throw new BadRequestException("Invalid request body", { image: ["An image file is required"] });
    }

    const caption = form.get("caption");
    const parsed = createPostSchema.safeParse(typeof caption === "string" ? { caption } : {});
    if (!parsed.success) {
      throw new BadRequestException("Invalid request body", z.flattenError(parsed.error).fieldErrors);
    }

    const post = await this.posts.createPost(req.userId, image, parsed.data);
    return NextResponse.json(post, { status: 201 });
  };
}

export const postController = new PostController();
