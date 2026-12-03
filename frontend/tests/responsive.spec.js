import { expect, test } from "@playwright/test";

test("keeps navigation and dialogs usable at small widths", async ({
  page,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/");
  await page.getByLabel("Email").fill("owner@taskforge.test");
  await page.getByPlaceholder("Your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: /Good morning/ }),
  ).toBeVisible();
  await expect(page.getByLabel("Search tasks")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(
    page.getByRole("navigation", { name: "Primary navigation" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Calendar" }).click();
  await expect(
    page.getByRole("heading", { name: "Task calendar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Previous period" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Overview" }).click();
  await page.getByRole("button", { name: "New task" }).click();
  const taskForm = page.locator("form.modal-form");
  const submitButton = taskForm.getByRole("button", { name: "Assign task" });
  await expect(submitButton).toBeVisible();
  await submitButton.scrollIntoViewIfNeeded();
  await expect(submitButton).toBeInViewport();
  await taskForm.getByRole("button", { name: "Cancel" }).click();
});
