import { z } from "zod";

import { safeString, timestampCursorPartsSchema } from "./common";

export const conversationIdParamsSchema = z.strictObject({
  id: safeString().pipe(z.uuid()).transform((id) => id.toLowerCase()),
});

const conversationCursorSchema = timestampCursorPartsSchema
  .transform(([lastMessageAt, id]) => ({ lastMessageAt: new Date(lastMessageAt), id }));

export const conversationQuerySchema = z.strictObject({
  cursor: conversationCursorSchema.optional(),
});
