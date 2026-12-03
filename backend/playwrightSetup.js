import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import Project from "./src/models/Project.js";
import Task from "./src/models/Task.js";
import Team from "./src/models/Team.js";
import User from "./src/models/User.js";
import WorkspaceTeam from "./src/models/WorkspaceTeam.js";

const password = "TaskForgeE2E!Password24";
const onboardingGuideCompletedAt = new Date();

export default async function setupPlaywrightDatabase() {
  const uri = process.env.E2E_MONGODB_URI;
  if (!uri || !new URL(uri).pathname.startsWith("/taskforge_e2e_")) {
    throw new Error("Playwright requires a dedicated taskforge_e2e database");
  }

  await mongoose.connect(uri);
  try {
    const passwordHash = await bcrypt.hash(password, 4);
    const [owner, member, lead, outsider, invitee] = await User.create([
      {
        name: "TaskForge Owner",
        email: "owner@taskforge.test",
        passwordHash,
        onboardingGuideCompletedAt,
      },
      {
        name: "TaskForge Member",
        email: "member@taskforge.test",
        passwordHash,
        onboardingGuideCompletedAt,
      },
      {
        name: "TaskForge Lead",
        email: "lead@taskforge.test",
        passwordHash,
        onboardingGuideCompletedAt,
      },
      {
        name: "TaskForge Outsider",
        email: "outsider@taskforge.test",
        passwordHash,
        onboardingGuideCompletedAt,
      },
      {
        name: "TaskForge Invitee",
        email: "invitee@taskforge.test",
        passwordHash,
        onboardingGuideCompletedAt,
      },
    ]);

    const workspace = await Team.create({
      name: "TaskForge E2E Workspace",
      owner: owner._id,
      members: [
        { user: owner._id, role: "OWNER" },
        { user: member._id, role: "MEMBER" },
        { user: lead._id, role: "TEAM_LEAD" },
      ],
    });
    const team = await WorkspaceTeam.create({
      workspace: workspace._id,
      name: "E2E Design Team",
      lead: lead._id,
      members: [member._id, lead._id],
    });
    const project = await Project.create({
      team: workspace._id,
      name: "E2E Product Project",
      status: "ACTIVE",
      createdBy: owner._id,
      members: [owner._id, member._id, lead._id],
      teamLeads: [lead._id],
    });

    const now = new Date();
    const currentMonthDue = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15, 12),
    );
    const nextMonthDue = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15, 12),
    );
    await Task.create([
      {
        project: project._id,
        team: team._id,
        title: "Seeded review task",
        description: "A task in the review workflow",
        status: "REVIEW",
        priority: "HIGH",
        assignee: member._id,
        createdBy: owner._id,
        reviewSubmittedAt: now,
        dueDate: currentMonthDue,
      },
      {
        project: project._id,
        team: team._id,
        title: "Current month agenda task",
        status: "TODO",
        priority: "MEDIUM",
        assignee: member._id,
        createdBy: owner._id,
        dueDate: currentMonthDue,
      },
      {
        project: project._id,
        team: team._id,
        title: "Next month agenda task",
        status: "TODO",
        priority: "LOW",
        assignee: member._id,
        createdBy: owner._id,
        dueDate: nextMonthDue,
      },
    ]);
  } finally {
    await mongoose.disconnect();
  }
}
