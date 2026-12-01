import type { PrismaClient } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { toRepositoryError } from "@/util/exceptions/toRepositoryError";

class TestAccountRepository {
  constructor(private readonly db: Pick<PrismaClient, "user"> = prisma) {}

  async preview(email: string) {
    try {
      return await this.db.user.findUnique({
        where: { email },
        select: {
          id: true, username: true,
          _count: { select: { posts: true, conversationsAsUserA: true, conversationsAsUserB: true } },
        },
      });
    } catch (error) {
      throw toRepositoryError(error);
    }
  }

  async remove(email: string, id: string) {
    try {
      // The previewed ID protects a replacement account registered under the same email.
      const result = await this.db.user.deleteMany({ where: { email, id } });
      return result.count === 1;
    } catch (error) {
      throw toRepositoryError(error);
    }
  }
}

export const testAccounts = new TestAccountRepository();
