import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import pg from "pg";

// Only the new random database is ever migrated, seeded or dropped.
const admin = process.env.E2E_POSTGRES_URL;
if (!admin) throw new Error("Set E2E_POSTGRES_URL to a local PostgreSQL admin connection first.");
const url = new URL(admin);
if (!["postgres:", "postgresql:"].includes(url.protocol) ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.search) {
  throw new Error("Use a loopback PostgreSQL connection without URL options.");
}
if (!existsSync(".next/BUILD_ID")) throw new Error("Run npm run build first.");
const database = "macgram_e2e_" + randomBytes(8).toString("hex");
const client = new pg.Client({ connectionString: admin });
url.pathname = "/" + database;
const env = {
  ...process.env, DATABASE_URL: url.href, PORT: "3483", APP_URL: "http://localhost:3483",
  NODE_ENV: "production", JWT_SECRET: randomBytes(32).toString("hex"), JWT_EXPIRES_IN: "1h",
  CODE_HMAC_SECRET: randomBytes(32).toString("hex"), RESEND_API_KEY: "test-mail",
  RESEND_FROM_EMAIL: "qa@example.invalid", RESEND_BASE_URL: "http://127.0.0.1:3484",
  SUPABASE_URL: "http://127.0.0.1:3484", SUPABASE_SECRET_KEY: "test-storage", SUPABASE_BUCKET: "qa",
  ELASTICSEARCH_URL: "http://127.0.0.1:3484", ELASTICSEARCH_API_KEY: "test-monitoring",
};
for (let endpoint = 12; endpoint <= 18; endpoint++) env[`API${endpoint}_TEST_DATABASE_URL`] = url.href;

function run(entry, args) {
  const result = spawnSync(process.execPath, [entry, ...args], { env, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${entry} failed (exit ${result.status}).`);
}

await client.connect();
try {
  await client.query(`CREATE DATABASE "${database}"`);
  try {
    run("node_modules/prisma/build/index.js", ["migrate", "deploy", "--config", "prisma7.config.ts"]);
    run("node_modules/tsx/dist/cli.mjs", ["prisma/seed.ts"]);
    run("node_modules/vitest/vitest.mjs", ["run"]);
    run("node_modules/@playwright/test/cli.js", ["test", ...process.argv.slice(2)]);
  } finally {
    await client.query(`DROP DATABASE "${database}" WITH (FORCE)`);
  }
} finally {
  await client.end();
}
