import ActivityLog from "../models/ActivityLog.js";
import Comment from "../models/Comment.js";
import Invitation from "../models/Invitation.js";
import Notification from "../models/Notification.js";
import Project from "../models/Project.js";
import Task from "../models/Task.js";
import WorkspaceTeam from "../models/WorkspaceTeam.js";

export async function deleteTaskData(taskIds) {
  if (!taskIds.length) return;
  await Promise.all([
    Task.deleteMany({ _id: { $in: taskIds } }),
    Comment.deleteMany({ task: { $in: taskIds } }),
    ActivityLog.deleteMany({ task: { $in: taskIds } }),
    Notification.deleteMany({ entityId: { $in: taskIds } }),
  ]);
}

export async function deleteProjectData(projectId) {
  const taskIds = await Task.find({ project: projectId }).distinct("_id");
  await Promise.all([
    deleteTaskData(taskIds),
    ActivityLog.deleteMany({ project: projectId }),
    Notification.deleteMany({ entityId: projectId }),
  ]);
}

export async function deleteWorkspaceData(workspaceId) {
  const projectIds = await Project.find({ team: workspaceId }).distinct("_id");
  await Promise.all(projectIds.map(deleteProjectData));
  await Promise.all([
    Project.deleteMany({ team: workspaceId }),
    WorkspaceTeam.deleteMany({ workspace: workspaceId }),
    Invitation.deleteMany({ workspace: workspaceId }),
    ActivityLog.deleteMany({ team: workspaceId }),
    Notification.deleteMany({ entityId: workspaceId }),
  ]);
}
