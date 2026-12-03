import { Router } from "express";
import { z } from "zod";
import Comment from "../models/Comment.js";
import Task from "../models/Task.js";
import ActivityLog from "../models/ActivityLog.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import {
  loadProjectAccess,
  requireTaskAccess,
} from "../middleware/membership.js";

const router = Router();
router.use(requireAuth);
const emitCommentEvent = (req, event, comment) => {
  req.app
    .get("io")
    ?.to(`project:${req.project._id}`)
    .to(`task:${req.task._id}`)
    .emit(event, comment);
};
const loadTask = asyncHandler(async (req, res, next) => {
  const task = await Task.findById(req.params.taskId);
  if (!task)
    return res
      .status(404)
      .json({ success: false, message: "Task not found" });
  req.task = task;
  req.params.projectId = task.project.toString();
  next();
});

const loadComment = asyncHandler(async (req, res, next) => {
  const comment = await Comment.findById(req.params.commentId);
  if (!comment)
    return res
      .status(404)
      .json({ success: false, message: "Comment not found" });
  const task = await Task.findById(comment.task);
  if (!task)
    return res.status(404).json({ success: false, message: "Task not found" });
  req.comment = comment;
  req.task = task;
  req.params.projectId = task.project.toString();
  next();
});

router.get(
  "/task/:taskId",
  loadTask,
  loadProjectAccess,
  requireTaskAccess,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await Comment.find({ task: req.task._id })
        .populate("user", "name avatar")
        .sort("createdAt"),
    });
  }),
);
router.post(
  "/task/:taskId",
  loadTask,
  loadProjectAccess,
  requireTaskAccess,
  validate(z.object({ content: z.string().trim().min(1).max(2000) })),
  asyncHandler(async (req, res) => {
    const comment = await Comment.create({
      task: req.task._id,
      user: req.user._id,
      content: req.body.content,
    });
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "added a comment",
    });
    const populated = await comment.populate("user", "name avatar");
    emitCommentEvent(req, "comment.created", populated);
    res.status(201).json({ success: true, data: populated });
  }),
);
router.patch(
  "/:commentId",
  loadComment,
  loadProjectAccess,
  requireTaskAccess,
  validate(z.object({ content: z.string().trim().min(1).max(2000) })),
  asyncHandler(async (req, res) => {
    if (req.comment.user.toString() !== req.user._id.toString())
      return res.status(403).json({
        success: false,
        message: "You can only edit your own comments",
      });
    req.comment.content = req.body.content;
    await req.comment.save();
    const populatedComment = await req.comment.populate("user", "name avatar");
    emitCommentEvent(req, "comment.updated", populatedComment);
    res.json({
      success: true,
      data: populatedComment,
    });
  }),
);
router.delete(
  "/:commentId",
  loadComment,
  loadProjectAccess,
  requireTaskAccess,
  asyncHandler(async (req, res) => {
    if (req.comment.user.toString() !== req.user._id.toString())
      return res.status(403).json({
        success: false,
        message: "You can only delete your own comments",
      });
    emitCommentEvent(req, "comment.deleted", {
      _id: req.comment._id,
      task: req.task._id,
    });
    await req.comment.deleteOne();
    res.status(204).send();
  }),
);
export default router;
