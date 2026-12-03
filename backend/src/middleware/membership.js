import Team from "../models/Team.js";
import Project from "../models/Project.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";
import Task from "../models/Task.js";

export const loadTeamMembership = async (req, res, next) => {
  const team = await Team.findById(req.params.teamId || req.params.workspaceId);
  if (!team)
    return res.status(404).json({ success: false, message: "Team not found" });
  const membership = team.members.find(
    (member) => member.user.toString() === req.user._id.toString(),
  );
  if (!membership)
    return res
      .status(403)
      .json({ success: false, message: "You are not a member of this team" });
  req.team = team;
  req.membership = membership;
  next();
};

export const loadProjectAccess = async (req, res, next) => {
  const project = await Project.findById(req.params.projectId);
  if (!project)
    return res
      .status(404)
      .json({ success: false, message: "Project not found" });
  const team = await Team.findById(project.team);
  const membership = team?.members.find(
    (member) => member.user.toString() === req.user._id.toString(),
  );
  if (!membership)
    return res
      .status(403)
      .json({ success: false, message: "You cannot access this project" });
  req.project = project;
  req.team = team;
  req.membership = membership;
  next();
};

export const canAccessTask = async ({
  task,
  project,
  team,
  membership,
  user,
}) => {
  if (["OWNER", "ADMIN"].includes(membership.role)) return true;
  const userId = user._id.toString();
  if (task.assignee?.toString() === userId) return true;
  if (membership.role !== "TEAM_LEAD") return false;
  if (project.teamLeads.some((member) => member.toString() === userId))
    return true;
  return Boolean(
    task.team &&
    (await WorkspaceTeam.exists({
      _id: task.team,
      workspace: team._id,
      lead: user._id,
    })),
  );
};

export const canAccessProject = async ({
  project,
  team,
  membership,
  user,
  task,
}) => {
  if (["OWNER", "ADMIN"].includes(membership.role)) return true;
  const userId = user._id.toString();
  if (project.members.some((member) => member.toString() === userId))
    return true;
  if (membership.role === "TEAM_LEAD") {
    if (project.teamLeads.some((member) => member.toString() === userId))
      return true;
    if (
      task &&
      (await canAccessTask({ task, project, team, membership, user }))
    )
      return true;
    const ledTeamIds = await WorkspaceTeam.find({
      workspace: team._id,
      lead: user._id,
    }).distinct("_id");
    if (
      ledTeamIds.length &&
      (await Task.exists({
        project: project._id,
        team: { $in: ledTeamIds },
      }))
    )
      return true;
  }
  if (task && (await canAccessTask({ task, project, team, membership, user })))
    return true;
  return Boolean(
    await Task.exists({ project: project._id, assignee: user._id }),
  );
};

export const requireProjectAccess = async (req, res, next) => {
  if (
    await canAccessProject({
      project: req.project,
      team: req.team,
      membership: req.membership,
      user: req.user,
      task: req.task,
    })
  )
    return next();
  return res.status(403).json({
    success: false,
    message: "You cannot access this project",
  });
};

export const projectTaskFilter = async ({
  project,
  team,
  membership,
  user,
}) => {
  const filter = { project: project._id };
  if (membership.role === "MEMBER") {
    filter.assignee = user._id;
  } else if (membership.role === "TEAM_LEAD") {
    const [teamIds, projectIds] = await Promise.all([
      WorkspaceTeam.find({
        workspace: team._id,
        lead: user._id,
      }).distinct("_id"),
      Project.find({
        team: team._id,
        teamLeads: user._id,
      }).distinct("_id"),
    ]);
    filter.$or = [
      { team: { $in: teamIds } },
      { assignee: user._id },
      { project: { $in: projectIds } },
    ];
  }
  return filter;
};

export const requireTaskAccess = async (req, res, next) => {
  if (
    await canAccessTask({
      task: req.task,
      project: req.project,
      team: req.team,
      membership: req.membership,
      user: req.user,
    })
  )
    return next();
  return res.status(403).json({
    success: false,
    message: "You can only access tasks assigned to you or your teams",
  });
};
