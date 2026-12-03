import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import User from "../models/User.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import { loadTeamMembership } from "../middleware/membership.js";
import { sendWorkspaceInvitation } from "../services/email.js";

const router = Router({ mergeParams: true });
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const inviteInput = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((email) => email.toLowerCase()),
  role: z.enum(["ADMIN", "TEAM_LEAD", "MEMBER"]).default("MEMBER"),
});

router.use(
  requireAuth,
  (req, res, next) => {
    req.params.teamId = req.params.workspaceId;
    next();
  },
  loadTeamMembership,
);

router.use((req, res, next) => {
  if (!["OWNER", "ADMIN"].includes(req.membership.role))
    return res.status(403).json({
      success: false,
      message: "Only workspace owners and admins can manage invitations",
    });
  next();
});

router.get(
  "/",
  asyncHandler(async (req, res) => {
    await Invitation.updateMany(
      {
        workspace: req.team._id,
        status: "PENDING",
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: "EXPIRED" } },
    );
    const invitations = await Invitation.find({
      workspace: req.team._id,
    })
      .select(
        "email role status invitedBy acceptedBy acceptedAt expiresAt createdAt",
      )
      .populate("invitedBy acceptedBy", "name email")
      .sort("-createdAt");
    res.json({ success: true, data: invitations });
  }),
);

router.post(
  "/",
  validate(inviteInput),
  asyncHandler(async (req, res) => {
    if (req.membership.role === "ADMIN" && req.body.role === "ADMIN")
      return res.status(403).json({
        success: false,
        message: "Only the workspace owner can invite admins",
      });

    const existingAccount = await User.findOne({
      email: req.body.email,
    }).select("_id");
    if (
      existingAccount &&
      req.team.members.some(
        (member) => member.user.toString() === existingAccount._id.toString(),
      )
    )
      return res.status(409).json({
        success: false,
        message: "This account is already a workspace member",
      });

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await Invitation.updateMany(
      {
        workspace: req.team._id,
        email: req.body.email,
        status: "PENDING",
        expiresAt: { $lte: new Date() },
      },
      { $set: { status: "EXPIRED" } },
    );
    let invitation = await Invitation.findOne({
      workspace: req.team._id,
      email: req.body.email,
      status: "PENDING",
      expiresAt: { $gt: new Date() },
    }).select("+tokenHash");

    const token = randomBytes(32).toString("base64url");
    if (invitation) {
      invitation.role = req.body.role;
      invitation.tokenHash = hashToken(token);
      invitation.invitedBy = req.user._id;
      invitation.expiresAt = expiresAt;
    } else {
      invitation = new Invitation({
        workspace: req.team._id,
        email: req.body.email,
        role: req.body.role,
        tokenHash: hashToken(token),
        invitedBy: req.user._id,
        expiresAt,
      });
    }
    await invitation.save();

    const origin = (
      process.env.FRONTEND_URL ||
      process.env.CLIENT_ORIGIN?.split(",")[0] ||
      "http://127.0.0.1:5173"
    )
      .trim()
      .replace(/\/+$/, "");
    const invitationUrl = `${origin}/?invite=${encodeURIComponent(token)}`;
    let delivery;
    try {
      delivery = await sendWorkspaceInvitation({
        to: req.body.email,
        workspaceName: req.team.name,
        url: invitationUrl,
      });
    } catch (error) {
      console.error("Workspace invitation email failed:", error.name);
      delivery = {
        sent: false,
        reason:
          error instanceof Error && error.message.startsWith("SMTP_")
            ? error.message
            : "Email delivery failed",
      };
    }
    const emailError = delivery.sent
      ? null
      : delivery.reason || "Email delivery failed";

    if (existingAccount) {
      const notification = await Notification.create({
        user: existingAccount._id,
        type: "TEAM_INVITATION",
        title: "Workspace invitation",
        message: `${req.user.name} invited you to ${req.team.name}.`,
        entityId: req.team._id,
      });
      req.app
        .get("io")
        ?.to(`user:${existingAccount._id}`)
        .emit("notification.created", notification);
    }

    res.status(201).json({
      success: true,
      message: delivery.sent
        ? "Invitation email sent"
        : `Invitation created, but email was not sent: ${emailError}. Share the secure link with the invitee.`,
      data: {
        id: invitation._id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        invitationUrl,
        emailSent: delivery.sent,
        emailError,
      },
    });
  }),
);

router.delete(
  "/:invitationId",
  asyncHandler(async (req, res) => {
    const invitation = await Invitation.findOne({
      _id: req.params.invitationId,
      workspace: req.team._id,
      status: "PENDING",
    });
    if (!invitation)
      return res
        .status(404)
        .json({ success: false, message: "Pending invitation not found" });
    invitation.status = "REVOKED";
    await invitation.save();
    res.status(204).send();
  }),
);

export default router;
