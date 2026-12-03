import { Router } from "express";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import Team from "../models/Team.js";
import Project from "../models/Project.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";
import User from "../models/User.js";
import ActivityLog from "../models/ActivityLog.js";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import { loadTeamMembership } from "../middleware/membership.js";
import { deleteWorkspaceData } from "../services/deleteProjectData.js";
import { passwordSchema } from "../validation/password.js";
import { issueEmailVerification } from "../services/emailVerification.js";

const router = Router();
const validTimeZone = (timezone) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch (error) {
    if (error instanceof RangeError) return false;
    throw error;
  }
};
const teamInput = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(500).optional(),
  logoUrl: z
    .union([
      z
        .string()
        .trim()
        .url()
        .max(2048)
        .refine((value) => /^https?:\/\//i.test(value)),
      z.literal(""),
    ])
    .optional(),
  settings: z
    .object({
      timezone: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .refine(validTimeZone, "Invalid timezone")
        .optional(),
      weekStartsOn: z.number().int().min(0).max(6).optional(),
    })
    .optional(),
});
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const teams = await Team.find({ "members.user": req.user._id }).populate(
      "members.user",
      "name email avatar",
    );
    res.json({ success: true, data: teams });
  }),
);
router.post(
  "/",
  validate(teamInput),
  asyncHandler(async (req, res) => {
    const team = await Team.create({
      ...req.body,
      owner: req.user._id,
      members: [{ user: req.user._id, role: "OWNER" }],
    });
    await ActivityLog.create({
      user: req.user._id,
      team: team._id,
      action: "created team",
    });
    res.status(201).json({ success: true, data: team });
  }),
);
router.get(
  "/:teamId",
  loadTeamMembership,
  asyncHandler(async (req, res) =>
    res.json({
      success: true,
      data: await req.team.populate("members.user", "name email avatar"),
    }),
  ),
);
router.patch(
  "/:teamId",
  loadTeamMembership,
  validate(teamInput.partial()),
  asyncHandler(async (req, res) => {
    if (!["OWNER", "ADMIN"].includes(req.membership.role))
      return res.status(403).json({
        success: false,
        message: "Only workspace owners and admins can update workspace settings",
      });
    Object.assign(req.team, req.body);
    await req.team.save();
    res.json({ success: true, data: req.team });
  }),
);
router.delete(
  "/:teamId",
  loadTeamMembership,
  asyncHandler(async (req, res) => {
    if (req.membership.role !== "OWNER")
      return res.status(403).json({
        success: false,
        message: "Only the team owner can delete the team",
      });
    await deleteWorkspaceData(req.team._id);
    await req.team.deleteOne();
    res.status(204).send();
  }),
);
router.get(
  "/:teamId/members",
  loadTeamMembership,
  asyncHandler(async (req, res) => {
    await req.team.populate("members.user", "name email avatar");
    res.json({ success: true, data: req.team.members });
  }),
);
router.post(
  "/:teamId/members",
  loadTeamMembership,
  validate(
    z.object({
      name: z.string().trim().min(2).max(80).optional(),
      email: z.string().email(),
      password: passwordSchema.optional(),
      role: z.enum(["ADMIN", "TEAM_LEAD", "MEMBER"]).default("MEMBER"),
    }).transform((values) => ({
      ...values,
      email: values.email.toLowerCase(),
    })),
  ),
  asyncHandler(async (req, res) => {
    if (!["OWNER", "ADMIN"].includes(req.membership.role))
      return res.status(403).json({
        success: false,
        message: "Only owners and admins can manage members",
      });
    if (req.membership.role === "ADMIN" && req.body.role === "ADMIN")
      return res
        .status(403)
        .json({ success: false, message: "Only the owner can create admins" });
    let user = await User.findOne({ email: req.body.email });
    const isNewAccount = !user;
    if (!user && (!req.body.name || !req.body.password))
      return res.status(422).json({
        success: false,
        message: "Name and password are required when creating an account",
      });
    if (!user)
      user = await User.create({
        name: req.body.name,
        email: req.body.email,
        passwordHash: await bcrypt.hash(req.body.password, 12),
        mustChangePassword: true,
        emailVerifiedAt: null,
      });
    if (isNewAccount) await issueEmailVerification(user);
    const existingMember = req.team.members.find(
      (member) => member.user.toString() === user._id.toString(),
    );
    if (existingMember) {
      if (user._id.toString() === req.team.owner.toString())
        return res.status(400).json({
          success: false,
          message: "The team owner's role cannot be changed",
        });
      if (req.membership.role === "ADMIN" && existingMember.role === "ADMIN")
        return res.status(403).json({
          success: false,
          message: "Only the owner can change admin roles",
        });
      if (
        req.membership.role === "ADMIN" &&
        !["TEAM_LEAD", "MEMBER"].includes(req.body.role)
      )
        return res
          .status(409)
          .json({ success: false, message: "User is already a team member" });
      if (
        req.membership.role === "OWNER" &&
        !["ADMIN", "TEAM_LEAD", "MEMBER"].includes(req.body.role)
      )
        return res
          .status(409)
          .json({ success: false, message: "User is already a team member" });
      const previousRole = existingMember.role;
      existingMember.role = req.body.role;
      await req.team.save();
      if (previousRole === "TEAM_LEAD" && req.body.role !== "TEAM_LEAD") {
        await Promise.all([
          WorkspaceTeam.updateMany(
            { workspace: req.team._id, lead: user._id },
            { $set: { lead: null } },
          ),
          Project.updateMany(
            { team: req.team._id, teamLeads: user._id },
            { $pull: { teamLeads: user._id } },
          ),
        ]);
      }
      const notification = await Notification.create({
        user: user._id,
        type: "ROLE_CHANGED",
        title: "Workspace role changed",
        message: `${req.user.name} changed your role in ${req.team.name} to ${req.body.role}.`,
        entityId: req.team._id,
      });
      req.app
        .get("io")
        ?.to(`user:${user._id}`)
        .emit("notification.created", notification);
      await req.team.populate("members.user", "name email avatar");
      return res.status(200).json({ success: true, data: req.team.members });
    }
    req.team.members.push({ user: user._id, role: req.body.role });
    await req.team.save();
    const notification = await Notification.create({
      user: user._id,
      type: "TEAM_INVITATION",
      title: "Added to a team",
      message: `${req.user.name} added you to ${req.team.name}.`,
      entityId: req.team._id,
    });
    req.app
      .get("io")
      ?.to(`user:${user._id}`)
      .emit("notification.created", notification);
    res.status(201).json({
      success: true,
      data: await req.team.populate("members.user", "name email avatar"),
    });
  }),
);
router.post(
  "/:teamId/members/:userId/password-reset",
  loadTeamMembership,
  asyncHandler(async (req, res) => {
    if (!["OWNER", "ADMIN"].includes(req.membership.role))
      return res.status(403).json({
        success: false,
        message: "Only owners and admins can reset member passwords",
      });
    const target = req.team.members.find(
      (member) => member.user.toString() === req.params.userId,
    );
    if (!target)
      return res
        .status(404)
        .json({ success: false, message: "Team member not found" });
    const targetId = target.user.toString();
    if (targetId === req.user._id.toString())
      return res.status(400).json({
        success: false,
        message: "Use account settings to change your own password",
      });
    if (
      req.membership.role === "ADMIN" &&
      (targetId === req.team.owner.toString() || target.role === "ADMIN")
    )
      return res.status(403).json({
        success: false,
        message: "Admins cannot reset owner or admin passwords",
      });
    const account = await User.findById(target.user);
    if (!account)
      return res
        .status(404)
        .json({ success: false, message: "Account not found" });
    const temporaryPassword = randomBytes(18).toString("base64url");
    account.passwordHash = await bcrypt.hash(temporaryPassword, 12);
    account.mustChangePassword = true;
    account.tokenVersion += 1;
    await account.save();
    const notification = await Notification.create({
      user: account._id,
      type: "ACCOUNT_PASSWORD_RESET",
      title: "Password reset",
      message: `${req.user.name} reset your password. Change it the next time you sign in.`,
      entityId: req.team._id,
    });
    req.app
      .get("io")
      ?.to(`user:${account._id}`)
      .emit("notification.created", notification);
    res.json({
      success: true,
      data: { userId: account._id, temporaryPassword },
    });
  }),
);
router.patch(
  "/:teamId/members/:userId",
  loadTeamMembership,
  validate(z.object({ role: z.enum(["ADMIN", "TEAM_LEAD", "MEMBER"]) })),
  asyncHandler(async (req, res) => {
    if (
      req.membership.role !== "OWNER" &&
      !(
        req.membership.role === "ADMIN" &&
        ["TEAM_LEAD", "MEMBER"].includes(req.body.role)
      )
    )
      return res
        .status(403)
        .json({ success: false, message: "You cannot assign this team role" });
    const target = req.team.members.find(
      (member) => member.user.toString() === req.params.userId,
    );
    if (!target)
      return res
        .status(404)
        .json({ success: false, message: "Team member not found" });
    if (target.user.toString() === req.team.owner.toString())
      return res.status(400).json({
        success: false,
        message: "The team owner's role cannot be changed",
      });
    if (req.membership.role === "ADMIN" && target.role === "ADMIN")
      return res.status(403).json({
        success: false,
        message: "Only the owner can change admin roles",
      });
    target.role = req.body.role;
    await req.team.save();
    if (target.role !== "TEAM_LEAD") {
      await Promise.all([
        WorkspaceTeam.updateMany(
          { workspace: req.team._id, lead: target.user },
          { $set: { lead: null } },
        ),
        Project.updateMany(
          { team: req.team._id, teamLeads: target.user },
          { $pull: { teamLeads: target.user } },
        ),
      ]);
    }
    const notification = await Notification.create({
      user: target.user,
      type: "ROLE_CHANGED",
      title: "Team role updated",
      message: `Your role in ${req.team.name} is now ${req.body.role}.`,
      entityId: req.team._id,
    });
    req.app
      .get("io")
      ?.to(`user:${target.user}`)
      .emit("notification.created", notification);
    res.json({ success: true, data: target });
  }),
);
router.delete(
  "/:teamId/members/:userId",
  loadTeamMembership,
  asyncHandler(async (req, res) => {
    if (!["OWNER", "ADMIN"].includes(req.membership.role))
      return res.status(403).json({
        success: false,
        message: "Only owners and admins can remove members",
      });
    const target = req.team.members.find(
      (member) => member.user.toString() === req.params.userId,
    );
    if (!target)
      return res
        .status(404)
        .json({ success: false, message: "Team member not found" });
    if (req.params.userId === req.team.owner.toString())
      return res
        .status(400)
        .json({ success: false, message: "The team owner cannot be removed" });
    if (req.membership.role === "ADMIN" && target.role === "ADMIN")
      return res.status(403).json({
        success: false,
        message: "Admins cannot remove other admins",
      });
    const before = req.team.members.length;
    req.team.members = req.team.members.filter(
      (member) => member.user.toString() !== req.params.userId,
    );
    if (req.team.members.length === before)
      return res
        .status(404)
        .json({ success: false, message: "Team member not found" });
    await req.team.save();
    await Promise.all([
      WorkspaceTeam.updateMany(
        { workspace: req.team._id },
        { $pull: { members: req.params.userId } },
      ),
      WorkspaceTeam.updateMany(
        { workspace: req.team._id, lead: req.params.userId },
        { $set: { lead: null } },
      ),
    ]);
    res.status(204).send();
  }),
);
export default router;
