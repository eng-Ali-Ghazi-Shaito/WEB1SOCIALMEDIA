import { z } from "zod";

import { safeString } from "@/validations/common";

const uuidSchema = safeString().uuid();
const dateTimeSchema = safeString().refine(
  (value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|[+-]\d{2}:\d{2})$/.test(value) && !Number.isNaN(Date.parse(value)),
  "Must be an ISO 8601 date-time",
);

export const messageSendSchema = z.object({
  recipientId: uuidSchema,
  conversationId: uuidSchema.optional(),
  clientMessageId: uuidSchema,
  body: safeString().trim().min(1).max(1000),
});

export const typingSchema = z.object({
  conversationId: uuidSchema,
  isTyping: z.boolean(),
});

export const conversationReadSchema = z.object({
  conversationId: uuidSchema,
  lastMessageCreatedAt: dateTimeSchema,
});

export const notificationReadSchema = z.object({
  createdAt: dateTimeSchema,
});
