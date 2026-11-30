import { z } from "zod";

import { CAPTION_MAX_LENGTH } from "@/config/constants";
import { safeString } from "./common";

export const postIdParamsSchema = z.strictObject({
  id: safeString().pipe(z.uuid()).transform((id) => id.toLowerCase()),
});

export const setPostLikeSchema = z.strictObject({
  liked: z.boolean(),
});

// Only the caption: the image arrives as a file part, not as JSON.
export const createPostSchema = z.strictObject({
  caption: safeString().trim().max(CAPTION_MAX_LENGTH).optional(),
});
