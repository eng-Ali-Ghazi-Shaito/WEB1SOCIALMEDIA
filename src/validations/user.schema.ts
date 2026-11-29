import { z } from "zod";

import { SEARCH_QUERY_MAX_LENGTH, USERNAME_MAX_LENGTH } from "@/config/constants";
import { safeString, timestampCursorPartsSchema } from "./common";



export const userSearchQuerySchema = z.strictObject({
  // trim awwal shi, la ykun "   " yefshal 3a min(1).
  // toLowerCase la2an el usernames ma7fuza bel database bi 7uruf zghire.
  q: safeString().trim().toLowerCase().min(1).max(SEARCH_QUERY_MAX_LENGTH),
});

// /users/ALI lezim yle2e ali: el usernames ma7fuza bi 7uruf zghire.
export const userKeyParamsSchema = z.strictObject({
  userKey: safeString().trim().toLowerCase().min(1).max(USERNAME_MAX_LENGTH),
});

// Nafs shakl el cursor taba3 el feed: tarikh_id.
const profileCursorSchema = timestampCursorPartsSchema
  .transform(([createdAt, id]) => ({ createdAt: new Date(createdAt), id }));

export const profileQuerySchema = z.strictObject({
  cursor: profileCursorSchema.optional(),
});

// #10 uses the id, not the username (PRD: PUT /api/users/:id/follow).
export const followParamsSchema = z.strictObject({
  userKey: z.guid(),
});

export const followBodySchema = z.strictObject({
  following: z.boolean(),
});
