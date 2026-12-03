import { createHash } from "node:crypto";
import { Router } from "express";
import Team from "../models/Team.js";
import Invitation from "../models/Invitation.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/validate.js";

const router = Router();
const hashToken = (token) => createHash("sha256").update(token).digest("hex");

router.get(
  "/:token",
  asyncHandler(async (req, res) => {
    const invitation = await Invitation.findOne({
      tokenHash: hashToken(req.params.token),
    }).select("+tokenHash");
    if (!invitation)
      return res
        .status(404)
        .json({ success: false, message: "Invitation not found" });
    if (
      invitation.status === "PENDING" &&
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      invitation.status = "EXPIRED";
      await invitation.save();
    }
    if (invitation.status !== "PENDING")
      return res.status(410).json({
        success: false,
        message:
          invitation.status === "EXPIRED"
            ? "This invitation has expired"
            : "This invitation is no longer available",
      });

    const workspace = await Team.findById(invitation.workspace).select("name");
    if (!workspace)
      return res
        .status(410)
        .json({
          success: false,
          message: "This workspace is no longer available",
        });

    res.json({
      success: true,
      data: {
        email: invitation.email,
        role: invitation.role,
        workspaceName: workspace.name,
        expiresAt: invitation.expiresAt,
      },
    });
  }),
);

router.post(
  "/:token/accept",
  requireAuth,
  asyncHandler(async (req, res) => {
    let invitation = await Invitation.findOne({
      tokenHash: hashToken(req.params.token),
    }).select("+tokenHash");
    if (!invitation)
      return res
        .status(404)
        .json({ success: false, message: "Invitation not found" });
    if (
      invitation.status === "ACCEPTED" &&
      invitation.acceptedBy?.toString() === req.user._id.toString()
    ) {
      return res.json({
        success: true,
        message: "Workspace invitation accepted",
        data: { workspaceId: invitation.workspace, role: invitation.role },
      });
    }
    if (req.user.email !== invitation.email)
      return res.status(403).json({
        success: false,
        message: "Sign in with the email address that received this invitation",
      });
    if (
      invitation.status === "PENDING" &&
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      await Invitation.updateOne(
        { _id: invitation._id, status: "PENDING" },
        { $set: { status: "EXPIRED" } },
      );
      invitation.status = "EXPIRED";
    }
    if (invitation.status !== "PENDING")
      return res.status(410).json({
        success: false,
        message:
          invitation.status === "EXPIRED"
            ? "This invitation has expired"
            : "This invitation is no longer available",
      });
    const workspace = await Team.findById(invitation.workspace);
    if (!workspace)
      return res
        .status(410)
        .json({
          success: false,
          message: "This workspace is no longer available",
        });

    invitation = await Invitation.findOneAndUpdate(
      {
        _id: invitation._id,
        status: "PENDING",
        expiresAt: { $gt: new Date() },
      },
      {
        $set: {
          status: "ACCEPTED",
          acceptedBy: req.user._id,
          acceptedAt: new Date(),
        },
      },
      { new: true },
    ).select("+tokenHash");
    if (!invitation) {
      const current = await Invitation.findOne({
        tokenHash: hashToken(req.params.token),
      }).select("status acceptedBy workspace role");
      if (
        current?.status === "ACCEPTED" &&
        current.acceptedBy?.toString() === req.user._id.toString()
      )
        return res.json({
          success: true,
          message: "Workspace invitation accepted",
          data: { workspaceId: current.workspace, role: current.role },
        });
      return res.status(410).json({
        success: false,
        message: "This invitation is no longer available",
      });
    }

    const alreadyMember = workspace.members.some(
      (member) => member.user.toString() === req.user._id.toString(),
    );
    const membershipUpdate = await Team.updateOne(
      { _id: workspace._id, "members.user": { $ne: req.user._id } },
      {
        $push: {
          members: {
            user: req.user._id,
            role: invitation.role,
            joinedAt: new Date(),
          },
        },
      },
    );
    if (!membershipUpdate.matchedCount) {
      const workspaceStillExists = await Team.exists({ _id: workspace._id });
      if (!workspaceStillExists) {
        await Invitation.updateOne(
          {
            _id: invitation._id,
            status: "ACCEPTED",
            acceptedBy: req.user._id,
          },
          {
            $set: { status: "PENDING" },
            $unset: { acceptedBy: "", acceptedAt: "" },
          },
        );
        return res.status(410).json({
          success: false,
          message: "This workspace is no longer available",
        });
      }
    }

    res.json({
      success: true,
      message: alreadyMember
        ? "You already belong to this workspace"
        : "Workspace invitation accepted",
      data: { workspaceId: workspace._id, role: invitation.role },
    });
  }),
);

export default router;
