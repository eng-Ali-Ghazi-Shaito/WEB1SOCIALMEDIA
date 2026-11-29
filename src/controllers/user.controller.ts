import { NextResponse } from "next/server";
import { z } from "zod";

import { userService, type UserService } from "@/services/user.service";
import type { AuthRequest } from "@/types/auth.types";
import { BadRequestException } from "@/util/exceptions/http/BadRequestException";
import {
  profileQuerySchema,
  userKeyParamsSchema,
  userSearchQuerySchema,
} from "@/validations/user.schema";

export class UserController {
  constructor(
    private readonly users: Pick<
      UserService,
      "getMe" | "searchUsers" | "getProfile"
    > = userService,
  ) {}

  // No Zod schema: #7 reads nothing from the URL or the body. The user comes from the session only.
  getMe = async (req: AuthRequest): Promise<NextResponse> => {
    const me = await this.users.getMe(req.userId);
    // Private: this body carries the email, so no shared cache may store it.
    return NextResponse.json(me, { headers: { "Cache-Control": "private, no-store" } });
  };

  search = async (req: AuthRequest): Promise<NextResponse> => {
    const { searchParams } = req.nextUrl;
    // ?q=a&q=b would silently keep the last one, so it is rejected instead.
    if (searchParams.getAll("q").length > 1) {
      throw new BadRequestException("Invalid search query", { q: ["Supply only one q"] });
    }

    const parsed = userSearchQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      throw new BadRequestException("Invalid search query", z.flattenError(parsed.error).fieldErrors);
    }

    const users = await this.users.searchUsers(parsed.data);
    return NextResponse.json({ users }, { headers: { "Cache-Control": "private, no-store" } });
  };
  getProfile = async (
    req: AuthRequest,
    context: { params: Promise<{ userKey: string }> },
  ): Promise<NextResponse> => {
    // Next.js 16: route params are a promise.
    const params = userKeyParamsSchema.safeParse(await context.params);
    if (!params.success) {
      throw new BadRequestException("Invalid username", z.flattenError(params.error).fieldErrors);
    }

    const { searchParams } = req.nextUrl;
    if (searchParams.getAll("cursor").length > 1) {
      throw new BadRequestException("Invalid profile query", { cursor: ["Supply only one cursor"] });
    }

    const query = profileQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!query.success) {
      throw new BadRequestException("Invalid profile query", z.flattenError(query.error).fieldErrors);
    }

    const profile = await this.users.getProfile(params.data.userKey, req.userId, query.data);
    return NextResponse.json(profile, { headers: { "Cache-Control": "private, no-store" } });
  };
}

export const userController = new UserController();
