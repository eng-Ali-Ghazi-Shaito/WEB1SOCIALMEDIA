import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";

async function main(args: string[]) {
  const database = new URL(env.DATABASE_URL);
  const confirmed = args.length === 1 && args[0] === "--confirm-empty-app-data";
  if (args.length > 0 && !confirmed) {
    process.stderr.write("Usage: npm run db:reset-app-data [-- --confirm-empty-app-data]\n");
    process.exitCode = 2;
    return;
  }
  if (!database.hostname.endsWith(".proxy.rlwy.net") || database.pathname !== "/railway") {
    throw new Error("This reset is restricted to the Railway public database named railway.");
  }

  const [users, posts, conversations, sessions, codes, loginLimits] = await Promise.all([
    prisma.user.count(),
    prisma.post.count(),
    prisma.conversation.count(),
    prisma.session.count(),
    prisma.authCode.count(),
    prisma.loginRateLimit.count(),
  ]);
  process.stdout.write(
    `Target: Railway PostgreSQL ${database.hostname}/railway\n` +
    `App data preview: ${users} users, ${posts} posts, ${conversations} conversations, ` +
    `${sessions} sessions, ${codes} auth codes, ${loginLimits} login rate-limit records.\n`,
  );

  if (!confirmed) {
    process.stdout.write("Preview only. Add -- --confirm-empty-app-data to delete application data.\n");
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.deleteMany({});
    await tx.loginRateLimit.deleteMany({});
  });
  process.stdout.write("Application data deleted. Database schema and migration history are intact.\n");
}

main(process.argv.slice(2))
  .catch((error: unknown) => {
    const code = error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "unknown";
    process.stderr.write(`Reset failed (${code}). Check Railway database connectivity and the target guard.\n`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
