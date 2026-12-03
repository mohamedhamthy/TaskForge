import { Buffer } from "node:buffer";
import { expect, test } from "@playwright/test";

const viewports = [
  [320, 568],
  [375, 667],
  [430, 932],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1440, 900],
  [1920, 1080],
];

const userId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const workspaceId = "111111111111111111111111";
const projectId = "222222222222222222222222";
const user = {
  id: userId,
  name: "Responsive QA Owner",
  email: "qa@example.test",
  mustChangePassword: false,
};
const workspace = {
  _id: workspaceId,
  name: "Responsive QA Workspace",
  owner: userId,
  members: [{ user: userId, role: "OWNER" }],
  settings: { weekStartsOn: 1 },
};
const project = {
  _id: projectId,
  name: "Responsive QA Project",
  team: workspaceId,
  members: [userId],
  teamLeads: [],
  status: "ACTIVE",
};

function makeTasks() {
  const today = new Date();
  const currentMonth = new Date(today.getFullYear(), today.getMonth(), 15);
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 15);
  return [
    ["333333333333333333333331", "Backlog responsive task", "BACKLOG", "LOW", null],
    [
      "333333333333333333333332",
      "Review onboarding and mobile readiness",
      "TODO",
      "HIGH",
      currentMonth,
    ],
    [
      "333333333333333333333333",
      "Check tablet layout and task details",
      "IN_PROGRESS",
      "MEDIUM",
      new Date(today.getFullYear(), today.getMonth(), Math.min(today.getDate() + 1, 28)),
    ],
    [
      "333333333333333333333334",
      "Review calendar and agenda layout",
      "REVIEW",
      "URGENT",
      nextMonth,
    ],
    ["333333333333333333333335", "Completed responsive task", "DONE", "LOW", null],
  ].map(([
    _id,
    title,
    status,
    priority,
    dueDate,
  ]) => ({
    _id,
    title,
    description: "Mocked responsive audit task description.",
    status,
    priority,
    project: projectId,
    assignee: { _id: userId, name: user.name },
    createdBy: { _id: userId, name: user.name },
    dueDate: dueDate?.toISOString() || null,
    labels: ["Responsive"],
    updatedAt: today.toISOString(),
  }));
}

async function installApiMocks(
  page,
  {
    authenticated = true,
    hasWorkspace = true,
    guideCompleted = true,
    userOverrides = {},
    failPasswordChange = false,
  } = {},
) {
  const tasks = makeTasks();
  const mockUser = { ...user, ...userOverrides };
  const mockWorkspace = {
    ...workspace,
    owner: mockUser.id,
    members: [{ user: mockUser.id, role: "OWNER" }],
  };
  let mockTeams = hasWorkspace ? [mockWorkspace] : [];
  let accountMustChangePassword = Boolean(mockUser.mustChangePassword);
  let guideCompletedAt = guideCompleted
    ? "2026-01-01T00:00:00.000Z"
    : null;
  const currentUser = (overrides = {}) => ({
    ...mockUser,
    mustChangePassword: accountMustChangePassword,
    ...overrides,
    onboardingGuideCompletedAt: guideCompletedAt,
  });

  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const method = route.request().method();
    let status = 200;
    let payload = { success: true, data: [] };

    if (pathname.endsWith("/auth/register") && method === "POST") {
      const registration = route.request().postDataJSON();
      payload = {
        success: true,
        message: "Registration successful. You can sign in now.",
        data: {
          user: currentUser({
            name: registration.name,
            email: registration.email,
          }),
          token: "responsive-audit-mock-token",
        },
      };
    } else if (pathname.endsWith("/auth/login") && method === "POST") {
      payload = {
        success: true,
        message: "Login Successful!",
        data: {
          user: currentUser(),
          token: "responsive-audit-mock-token",
        },
      };
    } else if (
      pathname.endsWith("/auth/change-password") &&
      method === "POST"
    ) {
      if (failPasswordChange) {
        status = 400;
        payload = {
          success: false,
          message: "Current password is incorrect",
        };
      } else {
        accountMustChangePassword = false;
        payload = {
          success: true,
          data: {
            user: currentUser(),
            token: "responsive-audit-updated-mock-token",
          },
        };
      }
    } else if (
      pathname.endsWith("/auth/guide-complete") &&
      method === "POST"
    ) {
      guideCompletedAt = "2026-01-02T00:00:00.000Z";
      payload = { success: true, data: { user: currentUser() } };
    } else if (pathname.endsWith("/auth/me")) {
      payload = {
        success: true,
        data: { user: currentUser() },
      };
    } else if (pathname.endsWith("/notifications")) {
      payload = { success: true, data: [] };
    } else if (
      pathname.includes("/workspaces/") &&
      pathname.endsWith("/teams")
    ) {
      payload = { success: true, data: [] };
    } else if (pathname.endsWith("/teams") && method === "POST") {
      const createdWorkspace = {
        ...mockWorkspace,
        ...route.request().postDataJSON(),
        _id: "555555555555555555555555",
      };
      mockTeams = [createdWorkspace];
      payload = {
        success: true,
        data: createdWorkspace,
      };
    } else if (pathname.endsWith("/teams")) {
      payload = { success: true, data: mockTeams };
    } else if (pathname.endsWith("/members")) {
      payload = {
        success: true,
        data: [{
          user: {
            _id: mockUser.id,
            name: mockUser.name,
            email: mockUser.email,
          },
          role: "OWNER",
        }],
      };
    } else if (pathname.endsWith("/projects")) {
      payload = { success: true, data: [project] };
    } else if (pathname.includes("/tasks/workspace/")) {
      payload = {
        success: true,
        data: tasks,
        pagination: { page: 1, limit: 100, hasMore: false, nextPage: null },
      };
    } else if (/\/tasks\/[a-f\d]{24}$/i.test(pathname)) {
      payload = { success: true, data: tasks[1] };
    }

    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(payload),
    });
  });
  if (authenticated) {
    await page.addInitScript(() =>
      localStorage.setItem("taskforge_token", "responsive-audit-mock-token"),
    );
  }
}

async function expectNoPageOverflow(page, width) {
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    documentClientWidth: document.documentElement.clientWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(
    dimensions.documentWidth,
    `Unexpected document overflow at ${width}px: ${JSON.stringify(dimensions)}`,
  ).toBeLessThanOrEqual(dimensions.documentClientWidth);
}

async function saveScreenshot(page, testInfo, name) {
  const { width, height } = page.viewportSize();
  await page.screenshot({
    path: testInfo.outputPath(`${name}-${width}x${height}.png`),
    fullPage: name === "login" || name === "registration",
  });
}

test("login and registration stay within every requested viewport", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await expect(page.getByLabel("Email")).toBeVisible();
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "login");
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page.getByLabel("Full name")).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "registration");
    await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
    await expect(page.getByLabel("Email")).toBeVisible();
  }
});

test("the Create menu lets a user create a workspace", async ({ page }) => {
  await installApiMocks(page, { hasWorkspace: false });
  await page.goto("/");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Create workspace" }).click();

  const form = page.locator("form.modal-form");
  await expect(form.getByRole("heading", { name: "Create workspace" })).toBeVisible();
  await form.getByLabel("Workspace name").fill("New workspace");
  await form.getByRole("button", { name: "Create workspace", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /New workspace/ }),
  ).toBeVisible();
});

test("finishing forced account setup saves changes and reaches workspace dashboard", async ({
  page,
}) => {
  const apiErrors = [];
  const setupRequests = [];
  page.on("response", (response) => {
    if (
      new URL(response.url()).pathname.startsWith("/api/") &&
      response.status() >= 400
    ) {
      apiErrors.push(`${response.status()} ${response.url()}`);
    }
  });
  page.on("request", (request) => {
    const pathname = new URL(request.url()).pathname;
    if (
      request.method() === "POST" &&
      (pathname.endsWith("/auth/change-password") ||
        pathname === "/api/teams")
    ) {
      setupRequests.push({
        path: pathname,
        body: request.postDataJSON(),
      });
    }
  });
  await installApiMocks(page, {
    hasWorkspace: false,
    userOverrides: { mustChangePassword: true },
  });
  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Password update required" }),
  ).toBeVisible();
  const passwordFields = page.locator('input[type="password"]');
  await passwordFields.nth(0).fill("Temporary!Password24");
  await passwordFields.nth(1).fill("NewSetup!Password24");
  await passwordFields.nth(2).fill("NewSetup!Password24");
  await page.getByRole("button", { name: "Finish Setup" }).click();

  let workspaceForm = page.locator("form.modal-form");
  await expect(
    workspaceForm.getByRole("heading", { name: "Create workspace" }),
  ).toBeVisible();
  await expect.poll(() => setupRequests.length).toBe(1);
  expect(setupRequests[0]).toEqual({
    path: "/api/auth/change-password",
    body: {
      currentPassword: "Temporary!Password24",
      newPassword: "NewSetup!Password24",
    },
  });

  await page.reload();
  workspaceForm = page.locator("form.modal-form");
  await expect(
    workspaceForm.getByRole("heading", { name: "Create workspace" }),
  ).toBeVisible();
  await workspaceForm
    .getByLabel("Workspace name")
    .fill("Initial Setup Workspace");
  await workspaceForm.evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });

  await expect(
    page.getByRole("button", { name: /Initial Setup Workspace/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Good morning, Responsive/ }),
  ).toBeVisible();
  expect(setupRequests[1]).toEqual({
    path: "/api/teams",
    body: expect.objectContaining({ name: "Initial Setup Workspace" }),
  });
  expect(setupRequests.filter(({ path }) => path === "/api/teams")).toHaveLength(1);
  expect(apiErrors).toEqual([]);
  await expect(workspaceForm).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        localStorage.getItem(
          "taskforge_workspace_setup_aaaaaaaaaaaaaaaaaaaaaaaa",
        ),
      ),
    )
    .toBeNull();

  await page.reload();
  await expect(
    page.getByRole("button", { name: /Initial Setup Workspace/ }),
  ).toBeVisible();
  await expect(page.locator("form.modal-form")).toHaveCount(0);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.getByLabel("Email").fill("qa@example.test");
  await page.getByPlaceholder("Your password").fill("NewSetup!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("button", { name: /Initial Setup Workspace/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: /Good morning, Responsive/ }),
  ).toBeVisible();
});

test("failed setup save shows its API error and does not open workspace creation", async ({
  page,
}) => {
  await installApiMocks(page, {
    hasWorkspace: false,
    userOverrides: { mustChangePassword: true },
    failPasswordChange: true,
  });
  await page.goto("/");

  const passwordFields = page.locator('input[type="password"]');
  await passwordFields.nth(0).fill("Temporary!Password24");
  await passwordFields.nth(1).fill("NewSetup!Password24");
  await passwordFields.nth(2).fill("NewSetup!Password24");
  await page.getByRole("button", { name: "Finish Setup" }).click();

  await expect(page.getByRole("status")).toContainText(
    "Current password is incorrect",
  );
  await expect(page.getByRole("heading", { name: "Password update required" }))
    .toBeVisible();
  await expect(page.locator("form.modal-form")).toHaveCount(0);
});

test("a new account can sign in directly after registration", async ({
  page,
}) => {
  await installApiMocks(page, {
    authenticated: false,
    guideCompleted: false,
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Register" }).click();
  await page.getByLabel("Full name").fill("Responsive QA Owner");
  await page.getByLabel("Email").fill("qa@example.test");
  await page.getByPlaceholder("Create a strong password").fill("TaskForgeE2E!Password24");
  await page.getByPlaceholder("Re-enter your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("You can sign in now");
  await page.getByPlaceholder("Your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: /Good morning, Responsive/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Welcome to TaskForge" }),
  ).toBeVisible();
});

test("the guide navigates, persists skip and finish, and can be reopened in Settings", async ({
  page,
}) => {
  await installApiMocks(page, { guideCompleted: false });
  await page.goto("/");

  const dialog = page.getByRole("dialog");
  const progress = page.getByRole("progressbar", { name: "Guide progress" });
  await expect(dialog).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Welcome to TaskForge" }),
  ).toBeVisible();
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(page.getByRole("button", { name: "Previous" })).toBeDisabled();

  await page.getByRole("button", { name: "Next" }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "2");
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await page.getByRole("button", { name: "Skip guide" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Open user guide" }).click();
  await expect(dialog).toBeVisible();

  for (let step = 1; step < 8; step += 1) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await expect(progress).toHaveAttribute("aria-valuenow", "8");
  await expect(
    page.getByRole("heading", { name: "Profile and settings" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Next" })).toHaveCount(0);
  await page.getByRole("button", { name: "Previous" }).click();
  await expect(progress).toHaveAttribute("aria-valuenow", "7");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Finish guide" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page.getByLabel("Email")).toBeVisible();
  await page.getByLabel("Email").fill("qa@example.test");
  await page.getByPlaceholder("Your password").fill("TaskForgeE2E!Password24");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: /Good morning, Responsive/ }),
  ).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the guide fits all requested viewports without page overflow", async ({
  page,
}, testInfo) => {
  await installApiMocks(page, { guideCompleted: false });
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    const bounds = await dialog.boundingBox();
    expect(bounds.x, `Guide left edge at ${width}px`).toBeGreaterThanOrEqual(0);
    expect(bounds.y, `Guide top edge at ${height}px`).toBeGreaterThanOrEqual(0);
    expect(
      bounds.x + bounds.width,
      `Guide right edge at ${width}px`,
    ).toBeLessThanOrEqual(width + 1);
    expect(
      bounds.y + bounds.height,
      `Guide bottom edge at ${height}px`,
    ).toBeLessThanOrEqual(height + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "user-guide");
  }
});

test("guide completion for one account does not suppress another account's guide", async ({
  browser,
}) => {
  const firstContext = await browser.newContext();
  const secondContext = await browser.newContext();
  const firstPage = await firstContext.newPage();
  const secondPage = await secondContext.newPage();
  try {
    await installApiMocks(firstPage, { guideCompleted: false });
    await firstPage.goto("/");
    await expect(firstPage.getByRole("dialog")).toBeVisible();
    await firstPage.getByRole("button", { name: "Skip guide" }).click();
    await expect(firstPage.getByRole("dialog")).toHaveCount(0);

    await installApiMocks(secondPage, {
      guideCompleted: false,
      userOverrides: {
        id: "bbbbbbbbbbbbbbbbbbbbbbbb",
        name: "Second QA User",
        email: "second@example.test",
      },
    });
    await secondPage.goto("/");
    await expect(secondPage.getByRole("dialog")).toBeVisible();
    await expect(
      secondPage.getByRole("heading", { name: "Welcome to TaskForge" }),
    ).toBeVisible();
  } finally {
    await firstContext.close();
    await secondContext.close();
  }
});

test("dashboard, list, calendar, navigation, and account settings are responsive", async ({
  page,
}, testInfo) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await installApiMocks(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good morning, Responsive/ })).toBeVisible();

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const label of ["Notifications", "Open user menu"]) {
      const bounds = await page.getByRole("button", { name: label }).boundingBox();
      expect(bounds.width, `${label} target width at ${width}px`).toBeGreaterThanOrEqual(40);
      expect(bounds.height, `${label} target height at ${width}px`).toBeGreaterThanOrEqual(40);
    }
    if (width <= 760) {
      const navigationTarget = await page
        .getByRole("button", { name: "Open navigation" })
        .boundingBox();
      expect(navigationTarget.width).toBeGreaterThanOrEqual(40);
      expect(navigationTarget.height).toBeGreaterThanOrEqual(40);
    }
    await page.getByRole("button", { name: "Board view" }).click();
    await expect(page.getByRole("button", { name: "Board view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "dashboard");

    if (width <= 760) {
      await page.getByRole("button", { name: "Open navigation" }).click();
      await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
      await page.getByRole("button", { name: "Calendar", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Task calendar" })).toBeVisible();
    } else {
      await page.getByRole("button", { name: "Calendar", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Task calendar" })).toBeVisible();
    }

    await page.getByRole("button", { name: "Month", exact: true }).click();
    await expect(page.getByRole("grid", { name: "Month calendar" })).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "calendar-month");
    await page.getByRole("button", { name: "Agenda", exact: true }).click();
    await expect(
      page
        .locator('[aria-label="Agenda tasks"] button')
        .filter({ hasText: "Review onboarding and mobile readiness" }),
    ).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "calendar-agenda");
    await page.getByRole("button", { name: "Week", exact: true }).click();
    await expect(page.getByRole("grid", { name: "Week calendar" })).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "calendar-week");

    await page.getByRole("button", { name: "Open navigation" }).isVisible().then(async (isVisible) => {
      if (isVisible) {
        await page.getByRole("button", { name: "Open navigation" }).click();
        await page.getByRole("button", { name: "Overview" }).click();
      } else {
        await page.getByRole("button", { name: "Overview" }).click();
      }
    });
    await page.getByRole("button", { name: "List view" }).click();
    await expect(page.getByRole("columnheader", { name: "Task" })).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "list");

    await page.getByRole("button", { name: "Open navigation" }).isVisible().then(async (isVisible) => {
      if (isVisible) {
        await page.getByRole("button", { name: "Open navigation" }).click();
        await page.getByRole("button", { name: "Settings" }).click();
      } else {
        await page.getByRole("button", { name: "Settings" }).click();
      }
    });
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "settings");
    await page.getByRole("button", { name: "Close settings" }).click();
  }
  expect(pageErrors).toEqual([]);
  await testInfo.attach("browser-console-errors.json", {
    body: Buffer.from(JSON.stringify(consoleErrors, null, 2)),
    contentType: "application/json",
  });
  expect(
    consoleErrors.filter(
      (message) =>
        !/websocket|socket\.io|ERR_CONNECTION_REFUSED/i.test(message),
    ),
  ).toEqual([]);
});

test("task dialogs and task details fit mobile, tablet, and desktop", async ({
  page,
}, testInfo) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  const snapshots = [
    [320, 568],
    [375, 667],
    [430, 932],
    [768, 1024],
    [1024, 768],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
  ];
  await installApiMocks(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good morning, Responsive/ })).toBeVisible();

  for (const [width, height] of snapshots) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "New task" }).click();
    const createDialog = page.locator("form.modal-form");
    await expect(createDialog).toBeVisible();
    const createBounds = await createDialog.boundingBox();
    expect(createBounds.x).toBeGreaterThanOrEqual(0);
    expect(createBounds.x + createBounds.width).toBeLessThanOrEqual(width + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "create-task");
    await createDialog.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("heading", { name: "Review onboarding and mobile readiness" }).click();
    const details = page.locator(".modal-backdrop").last().locator("section");
    await expect(details).toBeVisible();
    const detailsBounds = await details.boundingBox();
    expect(detailsBounds.x).toBeGreaterThanOrEqual(0);
    expect(detailsBounds.x + detailsBounds.width).toBeLessThanOrEqual(width + 1);
    const closeButton = await page
      .getByRole("button", { name: "Close task details" })
      .boundingBox();
    expect(closeButton.width).toBeGreaterThanOrEqual(40);
    expect(closeButton.height).toBeGreaterThanOrEqual(40);
    expect(closeButton.x).toBeGreaterThanOrEqual(detailsBounds.x);
    expect(closeButton.x + closeButton.width).toBeLessThanOrEqual(
      detailsBounds.x + detailsBounds.width,
    );
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "task-details");
    await page.getByRole("button", { name: "Close task details" }).click();
  }
  expect(pageErrors).toEqual([]);
  await testInfo.attach("browser-console-errors.json", {
    body: Buffer.from(JSON.stringify(consoleErrors, null, 2)),
    contentType: "application/json",
  });
  expect(
    consoleErrors.filter(
      (message) =>
        !/websocket|socket\.io|ERR_CONNECTION_REFUSED/i.test(message),
    ),
  ).toEqual([]);
});

test("notification, member, and team dialogs remain on screen", async ({
  page,
}, testInfo) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await installApiMocks(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good morning, Responsive/ })).toBeVisible();

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "Notifications" }).click();
    const notificationPanel = page.locator("#notification-panel");
    await expect(notificationPanel).toBeVisible();
    const notificationBounds = await notificationPanel.boundingBox();
    expect(notificationBounds.x).toBeGreaterThanOrEqual(0);
    expect(notificationBounds.x + notificationBounds.width).toBeLessThanOrEqual(
      width + 1,
    );
    expect(notificationBounds.y).toBeGreaterThanOrEqual(0);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "notifications");
    await page.getByRole("button", { name: "Notifications" }).click();

    await page.getByRole("button", { name: "Create", exact: true }).click();
    await page.getByRole("menuitem", { name: "Manage workspace teams" }).click();
    const teamsDialog = page.getByRole("dialog", { name: "Teams and team leads" });
    await expect(teamsDialog).toBeVisible();
    const teamsBounds = await teamsDialog.boundingBox();
    expect(teamsBounds.x).toBeGreaterThanOrEqual(0);
    expect(teamsBounds.x + teamsBounds.width).toBeLessThanOrEqual(width + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "workspace-teams");
    await page.getByRole("button", { name: "Close teams" }).click();

    await page.getByRole("button", { name: "Team members" }).click();
    const membersDialog = page.getByRole("dialog", { name: "Team members" });
    await expect(membersDialog).toBeVisible();
    const membersBounds = await membersDialog.boundingBox();
    expect(membersBounds.x).toBeGreaterThanOrEqual(0);
    expect(membersBounds.x + membersBounds.width).toBeLessThanOrEqual(width + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "team-members");
    await page.getByRole("button", { name: "Close team members" }).click();
  }
  expect(pageErrors).toEqual([]);
  await testInfo.attach("browser-console-errors.json", {
    body: Buffer.from(JSON.stringify(consoleErrors, null, 2)),
    contentType: "application/json",
  });
  expect(
    consoleErrors.filter(
      (message) =>
        !/websocket|socket\.io|ERR_CONNECTION_REFUSED/i.test(message),
    ),
  ).toEqual([]);
});

test("activity dialog and profile menu stay within the viewport", async ({
  page,
}, testInfo) => {
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await installApiMocks(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good morning, Responsive/ })).toBeVisible();

  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "View all" }).click();
    const activityDialog = page.locator(".modal-backdrop").last().locator("section");
    await expect(activityDialog.getByRole("heading", { name: "Recent activity" })).toBeVisible();
    const activityBounds = await activityDialog.boundingBox();
    expect(activityBounds.x).toBeGreaterThanOrEqual(0);
    expect(activityBounds.x + activityBounds.width).toBeLessThanOrEqual(width + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "activity");
    await page.getByRole("button", { name: "Close activity" }).click();

    await page.getByRole("button", { name: "Open user menu" }).click();
    const profileMenu = page.getByRole("menu", { name: "User menu" });
    await expect(profileMenu).toBeVisible();
    const menuBounds = await profileMenu.boundingBox();
    expect(menuBounds.x).toBeGreaterThanOrEqual(0);
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(width + 1);
    await expectNoPageOverflow(page, width);
    await saveScreenshot(page, testInfo, "profile-menu");
    await page.keyboard.press("Escape");
  }
  expect(pageErrors).toEqual([]);
});
