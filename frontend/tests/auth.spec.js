import { expect, test } from "@playwright/test";

test("registers an account, signs in, and logs out", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Register" }).click();
  await page.getByLabel("Full name").fill("Browser Test User");
  await page.getByLabel("Email").fill("new-user@taskforge.test");
  await page.getByPlaceholder("Create a strong password").fill("TaskForgeE2E!Password24");
  await page.getByPlaceholder("Re-enter your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(
    "You can sign in now",
  );

  await page.getByPlaceholder("Your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: /Good morning, Browser/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Welcome to TaskForge" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Skip guide" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in" }),
  ).toBeVisible();
});
