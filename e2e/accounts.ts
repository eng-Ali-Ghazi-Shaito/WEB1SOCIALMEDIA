import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

export const password = "Macgram test password!";

export function account() {
  const username = "qa_" + randomUUID().slice(0, 8);
  return { username, email: username + "@example.invalid", fullName: "QA Member", password };
}

export async function fill(page: Page, name: string, value: string) {
  await page.locator(`input[name="${name}"]:visible`).fill(value);
}

export async function submit(page: Page) {
  await page.locator('button[type="submit"]:visible').click();
}

export async function codeFor(page: Page, email: string): Promise<string> {
  const mail = await page.request.get("http://127.0.0.1:3484/inbox/" + encodeURIComponent(email));
  expect(mail.status()).toBe(200);
  const { code } = await mail.json();
  expect(code).toMatch(/^\d{6}$/);
  return code;
}

export async function signUp(page: Page) {
  const user = account();
  await page.goto("/signup");
  for (const [field, value] of Object.entries(user)) await fill(page, field, value);
  await submit(page);
  await expect(page).toHaveURL(/\/verify-email$/);
  await fill(page, "email", user.email);
  await fill(page, "code", await codeFor(page, user.email));
  await submit(page);
  await expect(page.getByRole("heading", { name: "Find people to follow" })).toBeVisible();
  return user;
}
