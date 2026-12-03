import { Router } from "express";
import { z } from "zod";
import Task from "../models/Task.js";
import ActivityLog from "../models/ActivityLog.js";
import Notification from "../models/Notification.js";
import Project from "../models/Project.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler, validate } from "../middleware/validate.js";
import {
  loadProjectAccess,
  loadTeamMembership,
  projectTaskFilter,
  requireProjectAccess,
  requireTaskAccess,
} from "../middleware/membership.js";
import { deleteTaskData } from "../services/deleteProjectData.js";

const router = Router();
const taskInput = z.object({
  title: z.string().trim().min(2).max(180),
  description: z.string().trim().max(5000).optional(),
  status: z
    .enum(["BACKLOG", "TODO", "IN_PROGRESS", "REVIEW", "DONE"])
    .optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assignee: z.string().nullable().optional(),
  team: z.string().regex(/^[a-f\d]{24}$/i).nullable().optional(),
  labels: z.array(z.string().max(30)).optional(),
  dueDate: z.coerce.date().nullable().optional(),
  position: z.number().min(0).optional(),
});
const canReviewTask = async (req) => {
  if (["OWNER", "ADMIN"].includes(req.membership.role)) return true;
  if (req.membership.role !== "TEAM_LEAD") return false;
  const userId = req.user._id.toString();
  const isProjectLead = req.project.teamLeads.some(
    (member) => member.toString() === userId,
  );
  if (isProjectLead) return true;
  return Boolean(
    req.task.team &&
      (await WorkspaceTeam.exists({
        _id: req.task.team,
        workspace: req.team._id,
        lead: req.user._id,
      })),
  );
};
const emitTaskEvent = (req, event, task) => {
  const projectId = task.project.toString();
  req.app
    .get("io")
    ?.to(`project:${projectId}`)
    .to(`task:${task._id}`)
    .emit(event, task);
};
router.use(requireAuth);
router.get(
  "/workspace/:workspaceId",
  loadTeamMembership,
  asyncHandler(async (req, res) => {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(
      Math.max(Number.parseInt(req.query.limit, 10) || 100, 1),
      100,
    );
    const projectIds = await Project.find({ team: req.team._id }).distinct(
      "_id",
    );
    const filter = { project: { $in: projectIds } };

    if (req.membership.role === "MEMBER") {
      filter.assignee = req.user._id;
    } else if (req.membership.role === "TEAM_LEAD") {
      const [teamIds, projectLeadIds] = await Promise.all([
        WorkspaceTeam.find({
          workspace: req.team._id,
          lead: req.user._id,
        }).distinct("_id"),
        Project.find({
          team: req.team._id,
          teamLeads: req.user._id,
        }).distinct("_id"),
      ]);
      filter.$or = [
        { team: { $in: teamIds } },
        { assignee: req.user._id },
        { project: { $in: projectLeadIds } },
      ];
    }

    const results = await Task.find(filter)
      .populate("assignee createdBy", "name email avatar")
      .populate("project", "name")
      .sort({ status: 1, position: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit + 1);
    const hasMore = results.length > limit;
    const tasks = hasMore ? results.slice(0, limit) : results;
    res.json({
      success: true,
      data: tasks,
      pagination: {
        page,
        limit,
        hasMore,
        nextPage: hasMore ? page + 1 : null,
      },
    });
  }),
);
router.get(
  "/project/:projectId",
  loadProjectAccess,
  requireProjectAccess,
  asyncHandler(async (req, res) => {
    const filter = await projectTaskFilter(req);
    if (req.query.status) filter.status = req.query.status;
    if (req.query.priority) filter.priority = req.query.priority;
    if (req.query.search) filter.$text = { $search: req.query.search };
    const tasks = await Task.find(filter)
      .populate("assignee createdBy", "name email avatar")
      .sort({ status: 1, position: 1 });
    res.json({ success: true, data: tasks });
  }),
);
router.get(
  "/:taskId",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  asyncHandler(async (req, res) =>
    res.json({
      success: true,
      data: await req.task.populate("assignee createdBy", "name email avatar"),
    }),
  ),
);
router.post(
  "/project/:projectId",
  loadProjectAccess,
  requireProjectAccess,
  validate(
    taskInput.pick({
      title: true,
      description: true,
      priority: true,
      assignee: true,
      team: true,
      labels: true,
      dueDate: true,
      position: true,
    }),
  ),
  asyncHandler(async (req, res) => {
    const isAdmin = ["OWNER", "ADMIN"].includes(req.membership.role);
    if (!isAdmin && req.membership.role !== "TEAM_LEAD")
      return res.status(403).json({
        success: false,
        message: "Only workspace admins and team leads can create tasks",
      });

    let taskTeam = null;
    if (req.body.team) {
      taskTeam = await WorkspaceTeam.findOne({
        _id: req.body.team,
        workspace: req.team._id,
      });
      if (!taskTeam)
        return res.status(404).json({
          success: false,
          message: "Team not found in this workspace",
        });
    }
    if (
      req.membership.role === "TEAM_LEAD" &&
      (!taskTeam || taskTeam.lead?.toString() !== req.user._id.toString())
    )
      return res.status(403).json({
        success: false,
        message: "Team leads can only create tasks for teams they lead",
      });

    if (
      req.body.assignee &&
      !req.team.members.some(
        (member) => member.user.toString() === req.body.assignee,
      )
    )
      return res.status(422).json({
        success: false,
        message: "Assignee must be a member of the workspace",
      });
    if (
      req.body.assignee &&
      taskTeam &&
      !taskTeam.members.some(
        (member) => member.toString() === req.body.assignee,
      )
    )
      return res.status(422).json({
        success: false,
        message: "Assignee must belong to the selected team",
      });

    if (req.body.assignee && !isAdmin && req.membership.role !== "TEAM_LEAD")
      return res.status(403).json({
        success: false,
        message: "Only owners and admins can assign tasks",
      });
    const task = await Task.create({
      ...req.body,
      project: req.project._id,
      team: taskTeam?._id || null,
      createdBy: req.user._id,
    });
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: task._id,
      action: "created task",
    });
    if (task.assignee) {
      const notification = await Notification.create({
        user: task.assignee,
        type: "TASK_ASSIGNED",
        title: "Task assigned",
        message: `${req.user.name} assigned you ${task.title}.`,
        entityId: task._id,
      });
      req.app
        .get("io")
        ?.to(`user:${task.assignee}`)
        .emit("notification.created", notification);
    }
    const populatedTask = await task.populate(
      "assignee createdBy",
      "name email avatar",
    );
    emitTaskEvent(req, "task.created", populatedTask);
    res.status(201).json({ success: true, data: populatedTask });
  }),
);
router.patch(
  "/:taskId",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  validate(taskInput.partial()),
  asyncHandler(async (req, res) => {
    const isOwnerOrAdmin = ["OWNER", "ADMIN"].includes(req.membership.role);
    const isTeamLead =
      req.membership.role === "TEAM_LEAD" &&
      (req.project.teamLeads.some(
        (member) => member.toString() === req.user._id.toString(),
      ) ||
        (req.task.team &&
          (await WorkspaceTeam.exists({
            _id: req.task.team,
            workspace: req.team._id,
            lead: req.user._id,
          }))));
    const isTaskParticipant = [req.task.createdBy, req.task.assignee].some(
      (id) => id && id.toString() === req.user._id.toString(),
    );
    if (!isOwnerOrAdmin && !isTeamLead && !isTaskParticipant)
      return res.status(403).json({
        success: false,
        message: "You can only update tasks you created or are assigned to",
      });
    if (
      req.body.assignee !== undefined &&
      !isOwnerOrAdmin &&
      !isTeamLead
    )
      return res.status(403).json({
        success: false,
        message: "Only workspace admins and team leads can assign tasks",
      });
    if (
      req.body.assignee &&
      !req.team.members.some(
        (member) => member.user.toString() === req.body.assignee,
      )
    )
      return res.status(422).json({
        success: false,
        message: "Assignee must be a member of the workspace",
      });
    if (req.body.team !== undefined) {
      if (req.body.team === null) {
        if (!isOwnerOrAdmin)
          return res.status(403).json({
            success: false,
            message: "Only workspace admins can remove the task's team",
          });
      } else {
        const nextTeam = await WorkspaceTeam.findOne({
          _id: req.body.team,
          workspace: req.team._id,
        });
        if (!nextTeam)
          return res.status(404).json({
            success: false,
            message: "Team not found in this workspace",
          });
        if (
          isTeamLead &&
          nextTeam.lead?.toString() !== req.user._id.toString()
        )
          return res.status(403).json({
            success: false,
            message: "Team leads can only assign tasks to their teams",
          });
        const effectiveAssignee =
          req.body.assignee === undefined
            ? req.task.assignee?.toString()
            : req.body.assignee;
        if (
          effectiveAssignee &&
          !nextTeam.members.some(
            (member) => member.toString() === effectiveAssignee,
          )
        )
          return res.status(422).json({
            success: false,
            message: "Assignee must belong to the selected team",
          });
      }
    }
    if (
      req.body.team === undefined &&
      req.body.assignee &&
      req.task.team
    ) {
      const currentTeam = await WorkspaceTeam.findOne({
        _id: req.task.team,
        workspace: req.team._id,
      });
      if (!currentTeam)
        return res.status(404).json({
          success: false,
          message: "Team not found in this workspace",
        });
      if (
        !currentTeam.members.some(
          (member) => member.toString() === req.body.assignee,
        )
      )
        return res.status(422).json({
          success: false,
          message: "Assignee must belong to the selected team",
        });
    }
    if (
      !isOwnerOrAdmin &&
      !isTeamLead &&
      Object.keys(req.body).some((key) => !["status"].includes(key))
    )
      return res.status(403).json({
        success: false,
        message: "Members can only change task status",
      });
    if (!isOwnerOrAdmin && req.body.status === "DONE")
      return res.status(403).json({
        success: false,
        message: "Tasks must be approved by a workspace admin or team lead",
      });
    const previousAssignee = req.task.assignee?.toString();
    Object.assign(req.task, req.body);
    await req.task.save();
    emitTaskEvent(req, "task.updated", req.task);
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "updated task",
      metadata: req.body,
    });
    if (
      req.task.assignee &&
      req.task.assignee.toString() !== previousAssignee
    ) {
      const notification = await Notification.create({
        user: req.task.assignee,
        type: "TASK_ASSIGNED",
        title: "Task assigned",
        message: `${req.user.name} assigned you ${req.task.title}.`,
        entityId: req.task._id,
      });
      req.app
        .get("io")
        ?.to(`user:${req.task.assignee}`)
        .emit("notification.created", notification);
    }
    res.json({
      success: true,
      data: await req.task.populate("assignee createdBy", "name email avatar"),
    });
  }),
);
router.delete(
  "/:taskId",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  asyncHandler(async (req, res) => {
    const isTeamLead =
      req.membership.role === "TEAM_LEAD" &&
      req.task.team &&
      (await WorkspaceTeam.exists({
        _id: req.task.team,
        workspace: req.team._id,
        lead: req.user._id,
      }));
    if (!["OWNER", "ADMIN"].includes(req.membership.role) && !isTeamLead)
      return res.status(403).json({
        success: false,
        message: "Only workspace admins or the assigned team lead can delete tasks",
      });
    emitTaskEvent(req, "task.deleted", {
      _id: req.task._id,
      project: req.project._id,
    });
    await deleteTaskData([req.task._id]);
    res.status(204).send();
  }),
);
router.patch(
  "/:taskId/move",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  validate(
    z.object({ status: taskInput.shape.status, position: z.number().min(0) }),
  ),
  asyncHandler(async (req, res) => {
    const isTeamLead =
      req.membership.role === "TEAM_LEAD" &&
      req.task.team &&
      (await WorkspaceTeam.exists({
        _id: req.task.team,
        workspace: req.team._id,
        lead: req.user._id,
      }));
    const isAllowed =
      ["OWNER", "ADMIN"].includes(req.membership.role) ||
      isTeamLead ||
      [req.task.createdBy, req.task.assignee].some(
        (id) => id && id.toString() === req.user._id.toString(),
      );
    if (!isAllowed)
      return res
        .status(403)
        .json({ success: false, message: "You cannot move this task" });
    if (
      !["OWNER", "ADMIN"].includes(req.membership.role) &&
      req.body.status === "DONE"
    )
      return res.status(403).json({
        success: false,
        message: "Tasks must be approved by a workspace admin or team lead",
      });
    const previousStatus = req.task.status;
    Object.assign(req.task, req.body);
    await req.task.save();
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "moved task",
      metadata: {
        from: previousStatus,
        to: req.body.status,
        position: req.body.position,
      },
    });
    emitTaskEvent(req, "task.moved", req.task);
    res.json({ success: true, data: req.task });
  }),
);
router.post(
  "/:taskId/submit-review",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  asyncHandler(async (req, res) => {
    if (req.task.assignee?.toString() !== req.user._id.toString())
      return res.status(403).json({
        success: false,
        message: "Only the assignee can submit this task for review",
      });
    if (req.task.status !== "REVIEW")
      return res.status(422).json({
        success: false,
        message: "Move the task to Review before submitting it",
      });
    req.task.reviewSubmittedAt = new Date();
    await req.task.save();
    emitTaskEvent(req, "task.updated", req.task);
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "submitted task for review",
    });
    const projectLeads = req.project.teamLeads.map((member) =>
      member.toString(),
    );
    const taskTeamLeads = req.task.team
      ? await WorkspaceTeam.find({
          _id: req.task.team,
          workspace: req.team._id,
          lead: { $ne: null },
        }).distinct("lead")
      : [];
    const reviewers = req.team.members.filter(
      (member) =>
        (["OWNER", "ADMIN"].includes(member.role) ||
          projectLeads.includes(member.user.toString()) ||
          taskTeamLeads.some(
            (lead) => lead.toString() === member.user.toString(),
          )) &&
        member.user.toString() !== req.user._id.toString(),
    );
    const notifications = await Notification.insertMany(
      reviewers.map((member) => ({
        user: member.user,
        type: "TASK_READY_FOR_REVIEW",
        title: "Task ready for review",
        message: `${req.user.name} submitted ${req.task.title} for review.`,
        entityId: req.task._id,
      })),
    );
    notifications.forEach((notification) =>
      req.app
        .get("io")
        ?.to(`user:${notification.user}`)
        .emit("notification.created", notification),
    );
    res.json({ success: true, data: req.task });
  }),
);
router.post(
  "/:taskId/request-changes",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  validate(z.object({ feedback: z.string().trim().min(2).max(3000) })),
  asyncHandler(async (req, res) => {
    if (!(await canReviewTask(req)))
      return res.status(403).json({
        success: false,
        message: "Only a project team leader can request changes",
      });
    req.task.status = "IN_PROGRESS";
    req.task.reviewFeedback = req.body.feedback;
    req.task.reviewedBy = req.user._id;
    req.task.reviewedAt = new Date();
    await req.task.save();
    emitTaskEvent(req, "task.updated", req.task);
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "requested changes",
      metadata: { feedback: req.body.feedback },
    });
    if (req.task.assignee) {
      const notification = await Notification.create({
        user: req.task.assignee,
        type: "TASK_CHANGES_REQUESTED",
        title: "Changes requested",
        message: `${req.user.name} requested changes on ${req.task.title}.`,
        entityId: req.task._id,
      });
      req.app
        .get("io")
        ?.to(`user:${req.task.assignee}`)
        .emit("notification.created", notification);
    }
    res.json({ success: true, data: req.task });
  }),
);
router.post(
  "/:taskId/approve-complete",
  asyncHandler(async (req, res, next) => {
    const task = await Task.findById(req.params.taskId);
    if (!task)
      return res
        .status(404)
        .json({ success: false, message: "Task not found" });
    req.params.projectId = task.project.toString();
    req.task = task;
    next();
  }),
  loadProjectAccess,
  requireTaskAccess,
  validate(z.object({ feedback: z.string().trim().max(3000).optional() })),
  asyncHandler(async (req, res) => {
    if (!(await canReviewTask(req)))
      return res.status(403).json({
        success: false,
        message: "Only a project team leader can approve tasks",
      });
    req.task.status = "DONE";
    req.task.reviewFeedback = req.body.feedback || req.task.reviewFeedback;
    req.task.reviewedBy = req.user._id;
    req.task.reviewedAt = new Date();
    await req.task.save();
    emitTaskEvent(req, "task.updated", req.task);
    await ActivityLog.create({
      user: req.user._id,
      team: req.team._id,
      project: req.project._id,
      task: req.task._id,
      action: "approved task and marked it complete",
    });
    if (req.task.assignee) {
      const notification = await Notification.create({
        user: req.task.assignee,
        type: "TASK_APPROVED",
        title: "Task approved",
        message: `${req.user.name} approved ${req.task.title}.`,
        entityId: req.task._id,
      });
      req.app
        .get("io")
        ?.to(`user:${req.task.assignee}`)
        .emit("notification.created", notification);
    }
    res.json({ success: true, data: req.task });
  }),
);
export default router;
