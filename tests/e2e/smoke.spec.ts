import { expect, test } from "@playwright/test";

test("landing page loads with a demo link", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "AI Interview Coach" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Try the demo" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Why not just use an AI chat?" })).toBeVisible();
});

test("personal mode redirects anonymous visitors to sign-in", async ({ page }) => {
  await page.goto("./app");
  await expect(page).toHaveURL(/\/interview-coach\/login/);
  await expect(page.getByRole("heading", { name: "Owner sign-in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("admin is gated too", async ({ page }) => {
  await page.goto("./admin");
  await expect(page).toHaveURL(/\/interview-coach\/login/);
});
