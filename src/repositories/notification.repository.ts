import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { DatabaseConnectionException } from "@/util/exceptions/DatabaseConnectionException";
import { RepositoryException } from "@/util/exceptions/repositoryExceptions";

// This repository changes only notifications owned by the authenticated recipient.
export class NotificationRepository {
  // Tests can provide a fake Prisma client; the app uses the shared database client.
  constructor(private readonly db = prisma) {}

  // The cutoff marks only notifications the client says it has displayed.
  async markReadThrough(
    recipientId: string,
    cutoff: Date,
    readAt: Date,
  ): Promise<void> {
    try {
      // The WHERE conditions make concurrent reads safe and leave already-read rows alone.
      await this.db.notification.updateMany({
        where: {
          recipientId,
          readAt: null,
          createdAt: { lte: cutoff },
        },
        data: { readAt },
      });
    } catch (error) {
      // Prisma details stay in the repository layer.
      if (error instanceof Prisma.PrismaClientInitializationError) {
        throw new DatabaseConnectionException(error);
      }
      throw new RepositoryException("Notification database update failed", error);
    }
  }
}

// Other layers share one repository instance while tests can construct their own.
export const notificationRepository = new NotificationRepository();
