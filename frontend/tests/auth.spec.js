import { expect, test } from "@playwright/test";

test("registers an account, enforces email verification, and logs out", async ({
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
    "verification email delivery failed",
  );

  await page.getByPlaceholder("Your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Verify your email" }),
  ).toBeVisible();
  await expect(
    page.getByText("new-user@taskforge.test", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in" }),
  ).toBeVisible();
});
