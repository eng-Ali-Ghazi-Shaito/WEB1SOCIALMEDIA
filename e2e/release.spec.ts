import { expect, test } from "@playwright/test";
import { codeFor, fill, signUp, submit } from "./accounts";

test("public forms fit the viewport and protected pages require login", async ({ page }) => {
  const errors: string[] = [];
  const identityRequests: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", req => {
    if (new URL(req.url()).pathname === "/api/users/me") identityRequests.push(req.url());
  });
  for (const path of ["/login", "/signup", "/forgot-password", "/reset-password"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.locator("form:visible")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(identityRequests).toEqual([]);
  await page.goto("/feed");
  await expect(page).toHaveURL(/\/login$/);
  expect(errors).toEqual([]);
});

test("verified member can upload, like and delete a photo", async ({ page, context }) => {
  const user = await signUp(page);
  const cookie = (await context.cookies()).find(item => item.name === "access_token");
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "Lax" });
  await page.goto("/posts/new");
  await page.getByLabel("Choose a photo").setInputFiles({
    name: "qa.png", mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64"),
  });
  await page.getByLabel("Write a caption").fill("Release test photo");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page).toHaveURL(/\/feed$/);
  const post = page.locator("article:visible").filter({ hasText: "Release test photo" });
  await expect.poll(() => post.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  await post.getByRole("button", { name: "Like", exact: true }).click();
  await expect(post.getByRole("button", { name: "Unlike" })).toBeVisible();
  await page.goto("/users/" + user.username);
  await page.getByRole("button", { name: "Open photo 1" }).click();
  await page.getByRole("button", { name: "Delete photo" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  await expect(page.getByRole("heading", { name: "Share photos" })).toBeVisible();
});

test("reset code changes the password and is single use", async ({ page }, info) => {
  // Each viewport owns a distinct account from the disposable database seed.
  const username = info.project.name === "phone" ? "carl_test" : "ali_test";
  const email = username === "ali_test" ? "ali@test.com" : "carl@test.com";
  const newPassword = "New test password!";
  await page.goto("/forgot-password");
  await fill(page, "email", email);
  await submit(page);
  await page.getByRole("link", { name: "Enter reset code", exact: true }).click();
  const code = await codeFor(page, email);
  await fill(page, "email", email);
  await fill(page, "code", code);
  await fill(page, "newPassword", newPassword);
  await submit(page);
  await page.getByRole("link", { name: "Log in with your new password" }).click();
  await fill(page, "identifier", username);
  await fill(page, "password", "Password123!");
  await submit(page);
  await expect(page.getByRole("alert")).toBeVisible();
  await fill(page, "password", newPassword);
  await submit(page);
  await expect(page).toHaveURL(/\/feed$/);
  const replay = await page.request.post("/api/auth/reset-password", { data: { email, code, newPassword } });
  expect(replay.status()).toBe(400);
});

test("two users can follow and exchange a live message that survives reload", async ({ browser, page, baseURL }) => {
  const other = await browser.newContext({ baseURL });
  try {
    const recipient = await other.newPage();
    const sender = await signUp(page);
    const peer = await signUp(recipient);
    await recipient.goto("/conversations/" + sender.username);
    await expect(recipient.getByRole("textbox", { name: "Message" })).toBeVisible();
    await expect(recipient.getByText(/Chat disconnected/)).toBeHidden();
    await page.goto("/search");
    await page.getByRole("textbox", { name: "Search" }).fill(peer.username);
    await page.locator(`a[href="/users/${peer.username}"]:visible`).first().click();
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await expect(page.getByRole("button", { name: "Following" })).toBeVisible();
    await page.getByRole("link", { name: "Message", exact: true }).click();
    await page.getByRole("textbox", { name: "Message" }).fill("See you at the demo");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const receivedMessage = recipient.getByRole("paragraph").filter({ hasText: /^See you at the demo$/ });
    await expect(receivedMessage).toBeVisible();
    await recipient.reload();
    await expect(receivedMessage).toBeVisible();
  } finally {
    await other.close();
  }
});
