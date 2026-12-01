import { defineConfig, devices } from "@playwright/test";

if (!process.env.DATABASE_URL?.match(/@(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\/macgram_e2e_[a-f0-9]{16}$/)) {
  throw new Error("Use npm run test:e2e to create an isolated database.");
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:3483",
    channel: process.env.E2E_CHROME_CHANNEL || undefined,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 768 } } },
    { name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } },
  ],
  webServer: [
    { command: "node e2e/providers.mjs", url: "http://127.0.0.1:3484/ready", reuseExistingServer: false },
    { command: "npm start", url: "http://localhost:3483/login", reuseExistingServer: false },
  ],
});
