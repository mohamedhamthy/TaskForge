import { expect, test } from "@playwright/test";

const ownerEmail = "owner@taskforge.test";
const password = "TaskForgeE2E!Password24";

async function signIn(page, email = ownerEmail) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByPlaceholder("Your password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: /Good morning/ }),
  ).toBeVisible();
}

async function createProject(page, name) {
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Create project" }).click();
  await page.getByLabel("Project name").fill(name);
  await page
    .locator("form.modal-form")
    .getByRole("button", { name: "Create project", exact: true })
    .click();
  await expect(page.getByRole("button", { name })).toBeVisible();
}

test("creates a workspace and navigates to it", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Create workspace" }).click();
  await page.getByLabel("Workspace name").fill("Browser Created Workspace");
  await page
    .getByRole("button", { name: "Create workspace", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: /Browser Created Workspace/ }),
  ).toBeVisible();
});

test("manages workspace teams and creates a project and task", async ({
  page,
}) => {
  await signIn(page);

  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Manage workspace teams" }).click();
  const teamsDialog = page.getByRole("dialog", {
    name: "Teams and team leads",
  });
  await expect(teamsDialog).toBeVisible();
  await teamsDialog.getByLabel("Team name").fill("Browser QA Team");
  await teamsDialog.getByRole("button", { name: "Create team" }).click();
  await expect(teamsDialog.getByText("Browser QA Team")).toBeVisible();
  await teamsDialog.getByRole("button", { name: "Close teams" }).click();

  const projectName = "Browser-created project";
  await createProject(page, projectName);
  await page.getByRole("button", { name: projectName, exact: true }).click();
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Task title").fill("Browser-created task");
  await page
    .locator("form.modal-form")
    .getByLabel("Project")
    .selectOption({ label: projectName });
  await page
    .locator("form.modal-form")
    .getByLabel("Assignee")
    .selectOption({ label: "TaskForge Member (MEMBER)" });
  await page.getByRole("button", { name: "Assign task" }).click();
  await expect(
    page.getByRole("heading", { name: "Browser-created task" }),
  ).toBeVisible();
  await page
    .getByLabel("Move Browser-created task to another column")
    .selectOption("progress");
});

test("edits and deletes projects and tasks with confirmation", async ({
  page,
}) => {
  await signIn(page);
  const projectName = "CRUD browser project";
  await createProject(page, projectName);

  await page.getByRole("button", { name: "Edit project" }).click();
  await page.getByLabel("Project name").fill("Edited browser project");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("button", { name: "Edited browser project", exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Task title").fill("Editable browser task");
  await page
    .locator("form.modal-form")
    .getByLabel("Project")
    .selectOption({ label: "Edited browser project" });
  await page.getByRole("button", { name: "Assign task" }).click();
  await page.getByRole("heading", { name: "Editable browser task" }).click();
  const taskDetails = page.locator(".modal-backdrop").last();
  await page.getByRole("button", { name: "Edit task" }).click();
  await page.getByLabel("Task title").fill("Updated browser task");
  await page.getByRole("button", { name: "Save task" }).click();
  await expect(
    taskDetails.getByRole("heading", {
      name: "Updated browser task",
      exact: true,
    }),
  ).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete task" }).click();
  await expect(
    taskDetails.getByRole("heading", {
      name: "Updated browser task",
      exact: true,
    }),
  ).toBeHidden();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete project" }).click();
  await expect(
    page.getByRole("button", { name: "Edited browser project", exact: true }),
  ).toBeHidden();
});

test("invites a workspace member and accepts the invite in another browser", async ({
  browser,
  page,
}) => {
  await signIn(page);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await page.getByRole("menuitem", { name: "Invite workspace member" }).click();
  await page.getByLabel("Invitee email").fill("invitee@taskforge.test");
  await page.getByRole("button", { name: "Create invitation" }).click();
  const invitationInput = page.getByLabel("Workspace invitation link");
  await expect(invitationInput).toBeVisible();
  const invitationUrl = await invitationInput.inputValue();

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  await inviteePage.goto(invitationUrl);
  await inviteePage.getByPlaceholder("Your password").fill(password);
  await inviteePage.getByRole("button", { name: "Sign in" }).click();
  await expect(
    inviteePage.getByRole("heading", { name: /Good morning/ }),
  ).toBeVisible();
  await inviteeContext.close();
});

test("supports board/list navigation, search, task status, and calendar periods", async ({
  page,
}) => {
  await signIn(page);
  await expect(
    page.getByRole("button", { name: "Board view" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByText("Task", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Board view" }).click();

  await page.getByLabel("Search tasks").fill("Seeded review task");
  await expect(
    page.getByRole("heading", { name: "Seeded review task" }),
  ).toBeVisible();
  await page.getByLabel("Search tasks").fill("");
  await page.getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("button", { name: "Agenda", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Current month agenda task/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Next month agenda task/ }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(
    page.getByRole("button", { name: /Next month agenda task/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Current month agenda task/ }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  const weekLabel = page
    .locator('section[aria-label="Task calendar"]')
    .locator("h2")
    .first();
  const previousWeek = await weekLabel.textContent();
  await page.getByRole("button", { name: "Next period" }).click();
  await expect(weekLabel).not.toHaveText(previousWeek);
});

test("shows review actions to workspace owners and synchronizes comments", async ({
  browser,
  page,
}) => {
  await signIn(page);
  await page.getByRole("heading", { name: "Seeded review task" }).click();
  await expect(
    page.getByRole("button", { name: "Approve & complete" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Request changes" }),
  ).toBeVisible();

  const memberContext = await browser.newContext();
  const memberPage = await memberContext.newPage();
  await signIn(memberPage, "member@taskforge.test");
  await memberPage.getByRole("heading", { name: "Seeded review task" }).click();
  await memberPage.getByLabel("Add a comment").fill("Realtime browser comment");
  await memberPage.getByRole("button", { name: "Comment" }).click();
  await expect(page.getByText("Realtime browser comment")).toBeVisible();
  memberPage.once("dialog", (dialog) => dialog.accept());
  await memberPage.getByRole("button", { name: "Delete your comment" }).click();
  await expect(page.getByText("Realtime browser comment")).toBeHidden();

  await page
    .getByLabel("Review feedback")
    .fill("Please clarify the acceptance criteria.");
  await page.getByRole("button", { name: "Request changes" }).click();
  await expect(
    page.getByRole("button", { name: "Request changes" }),
  ).toBeHidden();
  await memberPage.getByRole("button", { name: "Close task details" }).click();
  await memberPage
    .getByLabel("Move Seeded review task to another column")
    .selectOption("review");
  await memberPage.getByRole("heading", { name: "Seeded review task" }).click();
  await expect(
    memberPage.getByRole("button", { name: "Submit for review" }),
  ).toBeVisible();
  await memberPage.getByRole("button", { name: "Submit for review" }).click();
  await expect(
    page.getByRole("button", { name: "Approve & complete" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Approve & complete" }).click();
  await expect(page.getByText("DONE", { exact: true })).toBeVisible();
  await memberContext.close();
});

test("rejects cross-project requests from non-members", async ({ request }) => {
  const ownerLogin = await request.post(
    "http://127.0.0.1:5000/api/auth/login",
    { data: { email: ownerEmail, password } },
  );
  const ownerAuth = await ownerLogin.json();
  const ownerProjects = await request.get(
    "http://127.0.0.1:5000/api/projects",
    { headers: { Authorization: `Bearer ${ownerAuth.data.token}` } },
  );
  const projectId = (await ownerProjects.json()).data[0]._id;
  const projectResponse = await request.get(
    `http://127.0.0.1:5000/api/projects/${projectId}`,
    { headers: { Authorization: `Bearer ${ownerAuth.data.token}` } },
  );
  const workspaceId = (await projectResponse.json()).data.team;
  const loginResponse = await request.post(
    "http://127.0.0.1:5000/api/auth/login",
    { data: { email: "outsider@taskforge.test", password } },
  );
  expect(loginResponse.ok()).toBeTruthy();
  const { data } = await loginResponse.json();
  const unauthorizedProjectResponse = await request.get(
    `http://127.0.0.1:5000/api/projects/${projectId}`,
    { headers: { Authorization: `Bearer ${data.token}` } },
  );
  expect(unauthorizedProjectResponse.status()).toBe(403);
  const unauthorizedWorkspaceTasks = await request.get(
    `http://127.0.0.1:5000/api/tasks/workspace/${workspaceId}`,
    { headers: { Authorization: `Bearer ${data.token}` } },
  );
  expect(unauthorizedWorkspaceTasks.status()).toBe(403);
});

test("keeps member controls within their workspace role", async ({ page }) => {
  await signIn(page, "member@taskforge.test");
  await page.getByRole("button", { name: "E2E Product Project" }).click();
  await expect(page.getByRole("button", { name: "Edit project" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: "Delete project" }),
  ).toHaveCount(0);

  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "Manage workspace teams" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("menuitem", { name: "Create project" }),
  ).toHaveCount(0);
});

test("opens profile and account settings", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Change password" }),
  ).toBeVisible();
  await expect(
    page.getByText("TaskForge Owner", { exact: true }),
  ).toBeVisible();
});
