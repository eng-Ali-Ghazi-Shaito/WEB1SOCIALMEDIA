import { env } from "../src/config/env";
import { prisma } from "../src/lib/prisma";
import { testAccounts } from "../src/repositories/test-account.repository";
import { signupSchema } from "../src/validations/auth.schema";

async function main(args: string[]) {
  const [input, action, id] = args;
  const parsed = signupSchema.shape.email.safeParse(input);
  const preview = args.length === 1;
  if (!parsed.success || (!preview && !(args.length === 3 && action === "delete" && id))) {
    process.stderr.write("Usage: npm run db:reset-test-user -- EMAIL [delete PREVIEWED-ID]\n");
    process.exitCode = 2;
    return;
  }
  const email = parsed.data;
  const database = new URL(env.DATABASE_URL);
  process.stdout.write(`Database: ${database.host}${database.pathname}\n`);
  const account = await testAccounts.preview(email);
  if (!account) {
    process.stdout.write("No account with this email. You can sign up.\n");
    return;
  }
  const counts = account._count;
  process.stdout.write(`@${account.username} | ID ${account.id} | ${counts.posts} posts | ${counts.conversationsAsUserA + counts.conversationsAsUserB} conversations\n`);
  if (preview) {
    process.stdout.write("Preview only. Deletion also removes related database records, including both sides of these conversations. Uploaded image files stay in storage. To confirm, repeat the command with: delete " + account.id + "\n");
    return;
  }
  if (account.id !== id || !await testAccounts.remove(email, id)) {
    process.stderr.write("Account changed or ID did not match. Run the preview again.\n");
    process.exitCode = 1;
    return;
  }
  process.stdout.write("Test account deleted. You can now sign up with this email.\n");
}

main(process.argv.slice(2)).catch(() => {
  process.stderr.write("Database operation failed. Check DATABASE_URL and connectivity, then rerun the preview.\n");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
