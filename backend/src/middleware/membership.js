import Team from "../models/Team.js";
import Project from "../models/Project.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";

export const loadTeamMembership = async (req, res, next) => {
  const team = await Team.findById(
    req.params.teamId || req.params.workspaceId,
  );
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

export const requireTaskAccess = async (req, res, next) => {
  if (["OWNER", "ADMIN"].includes(req.membership.role)) return next();
  const userId = req.user._id.toString();
  const isAssignee = req.task.assignee?.toString() === userId;
  const isProjectLead = req.project.teamLeads.some(
    (member) => member.toString() === userId,
  );
  const isTeamLead =
    req.membership.role === "TEAM_LEAD" &&
    (isProjectLead ||
      (req.task.team &&
        (await WorkspaceTeam.exists({
          _id: req.task.team,
          workspace: req.team._id,
          lead: req.user._id,
        }))));
  if (isAssignee || isTeamLead) return next();
  return res.status(403).json({
    success: false,
    message: "You can only access tasks assigned to you or your teams",
  });
};
