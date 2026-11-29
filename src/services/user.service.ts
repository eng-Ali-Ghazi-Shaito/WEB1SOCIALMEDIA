import {
  FOLLOW_CHANGE_LIMIT,
  FOLLOW_WINDOW_MINUTES,
  PROFILE_POSTS_PAGE_SIZE,
  USER_SEARCH_PAGE_SIZE,
} from "@/config/constants";
import { userRepository, type UserRepository } from "@/repositories/user.repository";
import type {
  MyAccount,
  FollowBody,
  FollowResult,
  ProfileQuery,
  UserProfile,
  UserSearchQuery,
  UserSearchResult,
} from "@/types/user.types";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { AuthenticationFailedException } from "@/util/exceptions/http/AuthenticationException";
import { HttpException } from "@/util/exceptions/http/HttpException";
import { NotFoundException } from "@/util/exceptions/http/NotFoundException";
import { ServiceUnavailableException } from "@/util/exceptions/http/ServiceUnavailableException";
import { TooManyRequestsException } from "@/util/exceptions/http/TooManyRequestsException";

export class UserService {
  constructor(
    private readonly users: Pick<
      UserRepository,
      "findMe" | "searchUsers" | "findProfile" | "setFollow"
    > = userRepository,
  ) {}

  async getMe(userId: string): Promise<MyAccount> {
    try {
      const me = await this.users.findMe(userId);
      // The token is signed and unexpired, but the account behind it is gone: the same answer as no token.
      if (!me) throw new AuthenticationFailedException();
      // Dates leave this layer as ISO strings, so every endpoint sends the same format.
      return { ...me, createdAt: me.createdAt.toISOString() };
    } catch (error) {
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }

  async searchUsers(query: UserSearchQuery): Promise<UserSearchResult[]> {
    try {
      // The page size lives here, not in the repository: how many rows to show is a product rule.
      return await this.users.searchUsers(query.q, USER_SEARCH_PAGE_SIZE);
    } catch (error) {
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }
  async getProfile(username: string, viewerId: string, query: ProfileQuery): Promise<UserProfile> {
    try {
      // One post over the page size: if it came back, there is another page.
      const profile = await this.users.findProfile(
        username,
        viewerId,
        query.cursor,
        PROFILE_POSTS_PAGE_SIZE + 1,
      );
      if (!profile) throw new NotFoundException("User not found");

      const page = profile.posts.slice(0, PROFILE_POSTS_PAGE_SIZE);
      const posts = page.map(({ createdAt, ...post }) => ({
        ...post,
        createdAt: createdAt.toISOString(),
      }));

      // The cursor carries both sort values, so a deleted boundary post cannot skip a page.
      const last = posts.at(-1);
      const nextCursor =
        profile.posts.length > PROFILE_POSTS_PAGE_SIZE && last
          ? `${last.createdAt}_${last.id}`
          : null;

      return { ...profile, posts, nextCursor };
    } catch (error) {
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }
  async setFollow(targetId: string, viewerId: string, body: FollowBody): Promise<FollowResult> {
    // BadRequestException carries a fixed code, and the PRD names this one.
    if (targetId === viewerId) {
      throw new HttpException(400, "CANNOT_FOLLOW_SELF", "You cannot follow yourself");
    }

    try {
      const outcome = await this.users.setFollow(
        viewerId,
        targetId,
        body.following,
        FOLLOW_CHANGE_LIMIT,
        FOLLOW_WINDOW_MINUTES,
      );
      if (outcome === "not-found") throw new NotFoundException("User not found");
      if (outcome === "rate-limited") {
        throw new TooManyRequestsException(
          `You can change follows up to ${FOLLOW_CHANGE_LIMIT} times per hour`,
        );
      }
      return { following: body.following };
    } catch (error) {
      if (error instanceof DatabaseConnectionException) {
        throw new ServiceUnavailableException("Database temporarily unavailable");
      }
      throw error;
    }
  }
}

export const userService = new UserService();
