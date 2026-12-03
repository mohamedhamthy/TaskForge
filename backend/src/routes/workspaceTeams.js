import { Router } from "express";
import { z } from "zod";
import Team from "../models/Team.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import { loadTeamMembership } from "../middleware/membership.js";

const router = Router({ mergeParams: true });
const teamInput = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
});
const idList = z.array(z.string().regex(/^[a-f\d]{24}$/i)).default([]);

router.use(
  requireAuth,
  (req, res, next) => {
    req.params.teamId = req.params.workspaceId;
    next();
  },
  loadTeamMembership,
);

const loadWorkspaceTeam = asyncHandler(async (req, res, next) => {
  const team = await WorkspaceTeam.findOne({
    _id: req.params.workspaceTeamId,
    workspace: req.team._id,
  });
  if (!team)
    return res
      .status(404)
      .json({ success: false, message: "Team not found in this workspace" });
  req.workspaceTeam = team;
  next();
});

const isWorkspaceAdmin = (req) =>
  ["OWNER", "ADMIN"].includes(req.membership.role);
const isAssignedTeamLead = (req) =>
  req.membership.role === "TEAM_LEAD" &&
  req.workspaceTeam.lead?.toString() === req.user._id.toString();

async function validateTeamUsers(req, { lead, members }) {
  const users = [...new Set([lead, ...members].filter(Boolean))];
  if (!users.length) return;
  const workspaceUsers = new Map(
    req.team.members.map((member) => [member.user.toString(), member.role]),
  );
  for (const userId of users) {
    if (!workspaceUsers.has(userId))
      return "Every team lead and member must belong to this workspace";
  }
  if (lead && workspaceUsers.get(lead) !== "TEAM_LEAD")
    return "The assigned lead must have the Team Lead workspace role";
  return null;
}

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const filter = { workspace: req.team._id };
    if (req.membership.role === "TEAM_LEAD") filter.lead = req.user._id;
    else if (req.membership.role === "MEMBER") filter.members = req.user._id;
    const teams = await WorkspaceTeam.find(filter)
      .populate("lead members", "name email avatar")
      .sort("name");
    res.json({ success: true, data: teams });
  }),
);

router.post(
  "/",
  validate(
    teamInput.extend({
      lead: z
        .string()
        .regex(/^[a-f\d]{24}$/i)
        .nullable()
        .optional(),
      members: idList,
    }),
  ),
  asyncHandler(async (req, res) => {
    if (!isWorkspaceAdmin(req))
      return res.status(403).json({
        success: false,
        message: "Only workspace owners and admins can create teams",
      });
    const validationError = await validateTeamUsers(req, {
      lead: req.body.lead,
      members: req.body.members,
    });
    if (validationError)
      return res.status(422).json({ success: false, message: validationError });
    const members = [
      ...new Set([...req.body.members, req.body.lead].filter(Boolean)),
    ];
    const team = await WorkspaceTeam.create({
      workspace: req.team._id,
      name: req.body.name,
      description: req.body.description || "",
      lead: req.body.lead || null,
      members,
    });
    res.status(201).json({
      success: true,
      data: await team.populate("lead members", "name email avatar"),
    });
  }),
);

router.get(
  "/:workspaceTeamId",
  loadWorkspaceTeam,
  asyncHandler(async (req, res) => {
    const isAssigned =
      req.workspaceTeam.lead?.toString() === req.user._id.toString() ||
      req.workspaceTeam.members.some(
        (member) => member.toString() === req.user._id.toString(),
      );
    if (!isWorkspaceAdmin(req) && !isAssigned)
      return res.status(403).json({
        success: false,
        message: "You do not belong to this team",
      });
    res.json({
      success: true,
      data: await req.workspaceTeam.populate(
        "lead members",
        "name email avatar",
      ),
    });
  }),
);

router.patch(
  "/:workspaceTeamId",
  loadWorkspaceTeam,
  validate(teamInput.partial()),
  asyncHandler(async (req, res) => {
    const isAssignedLead = isAssignedTeamLead(req);
    if (!isWorkspaceAdmin(req) && !isAssignedLead)
      return res.status(403).json({
        success: false,
        message:
          "Only workspace admins or the assigned team lead can update this team",
      });
    Object.assign(req.workspaceTeam, req.body);
    await req.workspaceTeam.save();
    res.json({
      success: true,
      data: await req.workspaceTeam.populate(
        "lead members",
        "name email avatar",
      ),
    });
  }),
);

router.patch(
  "/:workspaceTeamId/lead",
  loadWorkspaceTeam,
  validate(z.object({ userId: z.string().regex(/^[a-f\d]{24}$/i) })),
  asyncHandler(async (req, res) => {
    if (!isWorkspaceAdmin(req))
      return res.status(403).json({
        success: false,
        message: "Only workspace owners and admins can assign team leads",
      });
    const validationError = await validateTeamUsers(req, {
      lead: req.body.userId,
      members: req.workspaceTeam.members.map((member) => member.toString()),
    });
    if (validationError)
      return res.status(422).json({ success: false, message: validationError });
    req.workspaceTeam.lead = req.body.userId;
    if (
      !req.workspaceTeam.members.some(
        (member) => member.toString() === req.body.userId,
      )
    )
      req.workspaceTeam.members.push(req.body.userId);
    await req.workspaceTeam.save();
    res.json({
      success: true,
      data: await req.workspaceTeam.populate(
        "lead members",
        "name email avatar",
      ),
    });
  }),
);

router.post(
  "/:workspaceTeamId/members",
  loadWorkspaceTeam,
  validate(z.object({ userId: z.string().regex(/^[a-f\d]{24}$/i) })),
  asyncHandler(async (req, res) => {
    const isAssignedLead = isAssignedTeamLead(req);
    if (!isWorkspaceAdmin(req) && !isAssignedLead)
      return res.status(403).json({
        success: false,
        message:
          "Only workspace admins or the assigned team lead can add members",
      });
    const validationError = await validateTeamUsers(req, {
      lead: null,
      members: [req.body.userId],
    });
    if (validationError)
      return res.status(422).json({ success: false, message: validationError });
    if (
      req.workspaceTeam.members.some(
        (member) => member.toString() === req.body.userId,
      )
    )
      return res
        .status(409)
        .json({ success: false, message: "User is already on this team" });
    req.workspaceTeam.members.push(req.body.userId);
    await req.workspaceTeam.save();
    res.status(201).json({
      success: true,
      data: await req.workspaceTeam.populate(
        "lead members",
        "name email avatar",
      ),
    });
  }),
);

router.delete(
  "/:workspaceTeamId/members/:userId",
  loadWorkspaceTeam,
  asyncHandler(async (req, res) => {
    const isAssignedLead = isAssignedTeamLead(req);
    if (!isWorkspaceAdmin(req) && !isAssignedLead)
      return res.status(403).json({
        success: false,
        message:
          "Only workspace admins or the assigned team lead can remove members",
      });
    if (req.workspaceTeam.lead?.toString() === req.params.userId)
      return res.status(400).json({
        success: false,
        message: "Assign another lead before removing the current team lead",
      });
    const before = req.workspaceTeam.members.length;
    req.workspaceTeam.members = req.workspaceTeam.members.filter(
      (member) => member.toString() !== req.params.userId,
    );
    if (before === req.workspaceTeam.members.length)
      return res
        .status(404)
        .json({ success: false, message: "Team member not found" });
    await req.workspaceTeam.save();
    res.status(204).send();
  }),
);

router.delete(
  "/:workspaceTeamId",
  loadWorkspaceTeam,
  asyncHandler(async (req, res) => {
    if (!isWorkspaceAdmin(req))
      return res.status(403).json({
        success: false,
        message: "Only workspace owners and admins can delete teams",
      });
    await req.workspaceTeam.deleteOne();
    res.status(204).send();
  }),
);

export default router;
