import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  CirclePlus,
  Filter,
  LayoutGrid,
  ListTodo,
  Plus,
  Users,
} from "lucide-react";

import AuthScreen from "./components/AuthScreen";
import ActivityModal from "./components/ActivityModal";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import TeamPermissions from "./components/TeamPermissions";
import TaskDetailsModal from "./components/TaskDetailsModal";
import UserGuide from "./components/UserGuide";
import DashboardInsights from "./components/dashboard/DashboardInsights";
import PasswordSettings from "./components/settings/PasswordSettings";
import ReviewWorkflowPanel from "./components/ReviewWorkflowPanel";
import TeamMembersModal from "./components/TeamMembersModal";
import WorkspaceTeamsModal from "./components/WorkspaceTeamsModal";
import TaskBoard from "./components/dashboard/TaskBoard";
import TaskList from "./components/dashboard/TaskList";
import SummaryCards from "./components/dashboard/SummaryCards";
import TaskCalendar from "./components/calendar/TaskCalendar";
import Dropdown from "./components/ui/Dropdown";
import Skeleton from "./components/ui/Skeleton";
import Toast from "./components/ui/Toast";
import Select from "./components/ui/Select";
import {
  CreateAdminModal,
  CreateMemberModal,
  CreateProjectModal,
  CreateTaskModal,
  InviteWorkspaceMemberModal,
  InviteToProjectModal,
} from "./components/WorkspaceModals";
import { useAuthStore } from "./store/auth";
import { api } from "./services/api";
import { connectSocket, disconnectSocket } from "./services/socket";
import { mapTask } from "./utils/taskMapper.js";

const columns = [
  { id: "backlog", label: "Backlog", tone: "slate" },
  { id: "todo", label: "To do", tone: "amber" },
  { id: "progress", label: "In progress", tone: "blue" },
  { id: "review", label: "In review", tone: "violet" },
  { id: "done", label: "Done", tone: "green" },
];

const navItems = [
  { label: "Overview", icon: LayoutGrid },
  { label: "My tasks", icon: ListTodo, count: 8 },
  { label: "Calendar", icon: CalendarDays },
];

const formatRole = (role) =>
  ({
    OWNER: "Owner",
    ADMIN: "Admin",
    TEAM_LEAD: "Team Lead",
    MEMBER: "Member",
  })[role] || "Member";

const workspaceSetupKey = (userId) => `taskforge_workspace_setup_${userId}`;

const mapWorkspaceTasks = (records, projects, userId) =>
  records.map((task, index) => {
    const projectId = String(task.project?._id || task.project || "");
    const project = projects.find(
      (entry) => String(entry._id || entry.id) === projectId,
    );
    const projectIndex = projects.findIndex(
      (entry) => String(entry._id || entry.id) === projectId,
    );
    return mapTask(task, {
      project: project?.name || task.project?.name || "Project",
      projectId,
      index,
      projectIndex: Math.max(projectIndex, 0),
      userId,
      includeMine: true,
    });
  });

function App() {
  const { user, initializing, initialize } = useAuthStore();
  const query = new URLSearchParams(window.location.search);
  const invitationToken = query.get("invite");
  useEffect(() => {
    initialize();
  }, [initialize]);

  if (initializing) return <WorkspaceLoader />;
  if (!user) return <AuthScreen invitationToken={invitationToken || ""} />;
  if (invitationToken)
    return <InvitationAcceptance user={user} token={invitationToken} />;
  return <WorkspaceApp key={user.id} user={user} />;
}

function InvitationAcceptance({ user, token }) {
  const { logout } = useAuthStore();
  const [error, setError] = useState("");
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .acceptInvitation(token)
      .then(({ data }) => {
        if (!active) return;
        localStorage.setItem(
          `taskforge_workspace_${user.id}`,
          data.workspaceId,
        );
        const url = new URL(window.location.href);
        url.searchParams.delete("invite");
        window.history.replaceState({}, "", url);
        setAccepted(true);
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      });
    return () => {
      active = false;
    };
  }, [token, user.id]);

  if (accepted) return <WorkspaceApp key={user.id} user={user} />;
  if (!error) return <WorkspaceLoader />;
  return (
    <main className="grid min-h-screen place-items-center bg-canvas p-6">
      <section className="w-full max-w-md rounded-xl border border-line bg-paper p-6 text-ink shadow-lg">
        <h1 className="font-display text-xl font-semibold">Invitation not accepted</h1>
        <p className="mt-3 text-sm text-muted" role="alert">{error}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            className="action-button bg-navy text-white"
            onClick={() => logout()}
          >
            Sign out and use invited account
          </button>
          <button
            className="action-button border border-line"
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.delete("invite");
              window.history.replaceState({}, "", url);
              window.location.reload();
            }}
          >
            Continue without invitation
          </button>
        </div>
      </section>
    </main>
  );
}

function WorkspaceLoader() {
  return (
    <div
      className="grid min-h-screen place-items-center bg-canvas p-6 text-muted"
      role="status"
      aria-label="Loading your workspace"
    >
      <span className="sr-only">Loading your workspace...</span>
      <div className="w-full max-w-3xl animate-pulse space-y-4" aria-hidden="true">
        <Skeleton className="h-10 w-48" />
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton className="h-24" key={item} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {[0, 1, 2, 3, 4].map((item) => (
            <Skeleton className="h-64" key={item} />
          ))}
        </div>
      </div>
    </div>
  );
}

function WorkspaceApp({ user }) {
  const {
    logout,
    completeGuide,
    successMessage,
    clearSuccessMessage,
  } = useAuthStore();
  const [tasks, setTasks] = useState([]);
  const [taskPagination, setTaskPagination] = useState({
    page: 0,
    limit: 100,
    hasMore: false,
    nextPage: null,
  });
  const [loadingMoreTasks, setLoadingMoreTasks] = useState(false);
  const taskPaginationRef = useRef(taskPagination);
  const [activeNav, setActiveNav] = useState("Overview");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All tasks");
  const [notifications, setNotifications] = useState(0);
  const [notificationItems, setNotificationItems] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [teams, setTeams] = useState([]);
  const [workspaceTeams, setWorkspaceTeams] = useState([]);
  const [teamsLoading, setTeamsLoading] = useState(!user.mustChangePassword);
  const [activeTeamId, setActiveTeamId] = useState("");
  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [viewMode, setViewMode] = useState("Board");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [taskForm, setTaskForm] = useState({
    title: "",
    description: "",
    assignee: "",
    team: "",
    dueDate: "",
    priority: "MEDIUM",
    projectId: "",
  });
  const [teamMembers, setTeamMembers] = useState([]);
  const [savingTask, setSavingTask] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [adminForm, setAdminForm] = useState({
    name: "",
    email: "",
    password: "",
  });
  const [projectForm, setProjectForm] = useState({ name: "", description: "" });
  const [savingOwnerAction, setSavingOwnerAction] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [memberForm, setMemberForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "MEMBER",
  });
  const [workspaceInviteOpen, setWorkspaceInviteOpen] = useState(false);
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(
    () =>
      !user.mustChangePassword &&
      localStorage.getItem(workspaceSetupKey(user.id)) === "pending",
  );
  const [workspaceInviteEmail, setWorkspaceInviteEmail] = useState("");
  const [workspaceInviteRole, setWorkspaceInviteRole] = useState("MEMBER");
  const [workspaceInviteUrl, setWorkspaceInviteUrl] = useState("");
  const [workspaceInviteEmailSent, setWorkspaceInviteEmailSent] = useState(false);
  const [workspaceInviteCopied, setWorkspaceInviteCopied] = useState(false);
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("MEMBER");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [manuallyOpenGuide, setManuallyOpenGuide] = useState(false);
  const [guideDismissed, setGuideDismissed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [taskComments, setTaskComments] = useState([]);
  const [taskActivity, setTaskActivity] = useState([]);
  const [taskDetailsLoading, setTaskDetailsLoading] = useState(false);
  const [commentDraft, setCommentDraft] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState("");
  const [deletingTask, setDeletingTask] = useState(false);
  const [reviewDraft, setReviewDraft] = useState("");
  const [savingReview, setSavingReview] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [workspaceTeamsOpen, setWorkspaceTeamsOpen] = useState(false);
  const [activityItems, setActivityItems] = useState([]);
  const [toast, setToast] = useState(null);
  const [workspaceError, setWorkspaceErrorState] = useState("");

  const setWorkspaceError = useCallback((message) => {
    setWorkspaceErrorState(message);
    if (message) setToast({ type: "error", message });
    else
      setToast((current) =>
        current?.type === "error" ? null : current,
      );
  }, []);

  useEffect(() => {
    if (!toast || toast.type === "error") return undefined;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    taskPaginationRef.current = taskPagination;
  }, [taskPagination]);
  useEffect(() => {
    if (!successMessage || teamsLoading) return undefined;
    const timer = window.setTimeout(clearSuccessMessage, 3600);
    return () => window.clearTimeout(timer);
  }, [clearSuccessMessage, successMessage, teamsLoading]);
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    let active = true;
    api
      .notifications()
      .then((response) => {
        if (!active) return;
        setNotificationItems(response.data || []);
        setNotifications(
          (response.data || []).filter((item) => !item.isRead).length,
        );
      })
      .catch((error) => {
        if (active) setWorkspaceError(error.message);
      });
    return () => {
      active = false;
    };
  }, [setWorkspaceError, user]);
  useEffect(() => {
    if (!user || user.mustChangePassword) return undefined;
    let active = true;
    api
      .teams()
      .then((response) => {
        if (!active) return;
        const nextTeams = response.data || [];
        const savedTeamId = localStorage.getItem(
          `taskforge_workspace_${user.id}`,
        );
        setTeams(nextTeams);
        setActiveTeamId((current) => {
          if (nextTeams.some((team) => team._id === current)) return current;
          return (
            nextTeams.find((team) => team._id === savedTeamId)?._id ||
            nextTeams[0]?._id ||
            ""
          );
        });
      })
      .catch((error) => {
        if (active) {
          setTeams([]);
          setActiveTeamId("");
          setWorkspaceError(error.message);
        }
      })
      .finally(() => {
        if (active) setTeamsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setWorkspaceError, user]);
  const openRecentActivity = async () => {
    if (!projects[0]) {
      setWorkspaceError("Create a project before viewing project activity.");
      return;
    }
    try {
      const response = await api.activity(projects[0]._id, 1);
      setActivityItems(response.data || []);
      setActivityOpen(true);
    } catch (error) {
      setWorkspaceError(error.message);
    }
  };
  const handleNotificationClick = async (item) => {
    setNotificationOpen(false);
    if (!item.isRead) {
      try {
        await api.markNotificationRead(item._id);
        setNotificationItems((items) =>
          items.map((notification) =>
            notification._id === item._id
              ? { ...notification, isRead: true }
              : notification,
          ),
        );
        setNotifications((count) => Math.max(0, count - 1));
      } catch (error) {
        setWorkspaceError(error.message);
      }
    }

    if (item.type.startsWith("TASK_")) {
      await openTaskDetails(item.entityId);
      return;
    }
    if (item.type === "PROJECT_MEMBER_ADDED") {
      const project = projects.find((entry) => entry._id === item.entityId);
      if (project) {
        setQuery(project.name);
        setActiveNav("Overview");
        setSettingsOpen(false);
      }
      return;
    }
    if (
      ["TEAM_INVITATION", "ROLE_CHANGED", "ACCOUNT_PASSWORD_RESET"].includes(
        item.type,
      )
    )
      setMembersOpen(true);
  };
  useEffect(() => {
    if (!activeTeamId) return;
    let active = true;
    const loadWorkspace = async () => {
      try {
        const [
          memberResponse,
          projectResponse,
          workspaceTeamResponse,
          taskResponse,
        ] = await Promise.all([
          api.teamMembers(activeTeamId),
          api.projects(),
          api.workspaceTeams(activeTeamId),
          api.workspaceTasks(activeTeamId),
        ]);
        if (!active) return;
        const nextProjects = (projectResponse.data || []).filter(
          (project) =>
            String(project.team?._id || project.team) === activeTeamId,
        );
        setActiveProjectId((current) =>
          nextProjects.some((project) => project._id === current)
            ? current
            : "",
        );
        setTeamMembers(memberResponse.data || []);
        setWorkspaceTeams(workspaceTeamResponse.data || []);
        setProjects(nextProjects);
        setTaskForm((current) => ({
          ...current,
          projectId: nextProjects.some((project) => project._id === current.projectId)
            ? current.projectId
            : nextProjects[0]?._id || "",
        }));
        setTasks(
          mapWorkspaceTasks(
            taskResponse.data || [],
            nextProjects,
            user.id,
          ),
        );
        setTaskPagination(taskResponse.pagination || {
          page: 1,
          limit: 100,
          hasMore: false,
          nextPage: null,
        });
      } catch (error) {
        if (active) setWorkspaceError(error.message);
      }
    };
    loadWorkspace();
    return () => {
      active = false;
    };
  }, [activeTeamId, setWorkspaceError, user]);
  const loadMoreTasks = async () => {
    if (!activeTeamId || loadingMoreTasks || !taskPagination.hasMore) return;
    setLoadingMoreTasks(true);
    try {
      const response = await api.workspaceTasks(
        activeTeamId,
        taskPagination.nextPage,
        taskPagination.limit,
      );
      const mappedTasks = mapWorkspaceTasks(
        response.data || [],
        projects,
        user.id,
      );
      setTasks((current) => {
        const existingIds = new Set(current.map((task) => String(task.id)));
        return [
          ...current,
          ...mappedTasks.filter((task) => !existingIds.has(String(task.id))),
        ];
      });
      setTaskPagination(response.pagination);
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setLoadingMoreTasks(false);
    }
  };
  useEffect(() => {
    if (!projects.length) return undefined;
    let active = true;
    const loadActivity = async () => {
      try {
        const responses = await Promise.all(
          projects.map((project) => api.activity(project._id, 1)),
        );
        if (active)
          setActivityItems(
            responses.flatMap((response) => response.data || []),
          );
      } catch (error) {
        if (active) setWorkspaceError(error.message);
      }
    };
    loadActivity();
    return () => {
      active = false;
    };
  }, [projects, setWorkspaceError]);
  const currentMember = teamMembers.find(
    (member) => String(member.user?._id || member.user) === user.id,
  );
  const isOwner = currentMember?.role === "OWNER";
  const isAdmin = currentMember?.role === "ADMIN";
  const canManageProjects = isOwner || isAdmin;
  const isTeamLead = currentMember?.role === "TEAM_LEAD";
  const socketProjects = useMemo(
    () =>
      projects.map((project) => ({
        id: project._id,
        name: project.name,
        canJoinRoom:
          canManageProjects ||
          (isTeamLead &&
            project.teamLeads?.some(
              (member) => String(member?._id || member) === user.id,
            )) ||
          project.members?.some(
            (member) => String(member?._id || member) === user.id,
          ),
      })),
    [canManageProjects, isTeamLead, projects, user.id],
  );
  const socketTaskIds = useMemo(
    () => tasks.map((task) => task.id).join(","),
    [tasks],
  );
  const selectedTaskId = selectedTask?._id;
  const selectedTaskIdRef = useRef(selectedTaskId);
  useEffect(() => {
    selectedTaskIdRef.current = selectedTaskId;
  }, [selectedTaskId]);
  useEffect(() => {
    if (!socketProjects.length) return undefined;
    const socket = connectSocket();
    if (!socket) return undefined;
    let active = true;
    const joinRooms = () => {
      socketProjects.filter((project) => project.canJoinRoom).forEach((project) =>
        socket.emit("room:join", { type: "project", id: project.id }),
      );
      socketTaskIds
        .split(",")
        .filter(Boolean)
        .forEach((id) => socket.emit("room:join", { type: "task", id }));
    };
    const refreshTasks = async () => {
      try {
        const pageCount = Math.max(taskPaginationRef.current.page, 1);
        const responses = await Promise.all(
          Array.from({ length: pageCount }, (_, index) =>
            api.workspaceTasks(activeTeamId, index + 1),
          ),
        );
        if (!active) return;
        const records = [
          ...new Map(
            responses
              .flatMap((response) => response.data || [])
              .map((task) => [String(task._id), task]),
          ).values(),
        ];
        setTasks(mapWorkspaceTasks(records, socketProjects, user.id));
        if (responses.length)
          setTaskPagination(responses[responses.length - 1].pagination);
      } catch (error) {
        if (active) setWorkspaceError(error.message);
      }
    };
    const refreshSelectedTask = async (task) => {
      const currentTaskId = selectedTaskIdRef.current;
      if (String(task?._id) === String(currentTaskId)) {
        try {
          const response = await api.task(currentTaskId);
          if (active) setSelectedTask(response.data);
        } catch (error) {
          if (!active) return;
          if (error.status === 404) setSelectedTask(null);
          else setWorkspaceError(error.message);
        }
      }
      refreshTasks();
    };
    const refreshComments = async (comment) => {
      const taskId = String(comment?.task?._id || comment?.task || "");
      const currentTaskId = selectedTaskIdRef.current;
      if (!currentTaskId || taskId !== String(currentTaskId)) return;
      try {
        const [comments, activity] = await Promise.all([
          api.comments(currentTaskId),
          api.taskActivity(currentTaskId),
        ]);
        if (!active) return;
        setTaskComments(comments.data || []);
        setTaskActivity(activity.data || []);
      } catch (error) {
        if (active) setWorkspaceError(error.message);
      }
    };
    const handleTaskDeleted = (task) => {
      if (String(task?._id) === String(selectedTaskIdRef.current))
        setSelectedTask(null);
      refreshTasks();
    };
    joinRooms();
    socket.on("task.created", refreshSelectedTask);
    socket.on("task.updated", refreshSelectedTask);
    socket.on("task.moved", refreshSelectedTask);
    socket.on("task.deleted", handleTaskDeleted);
    socket.on("comment.created", refreshComments);
    socket.on("comment.updated", refreshComments);
    socket.on("comment.deleted", refreshComments);
    const receiveNotification = (notification) => {
      setNotificationItems((items) => [notification, ...items]);
      setNotifications((count) => count + 1);
      if (notification.type === "TASK_ASSIGNED") refreshTasks();
    };
    socket.on("notification.created", receiveNotification);
    return () => {
      socket.off("task.created", refreshSelectedTask);
      socket.off("task.updated", refreshSelectedTask);
      socket.off("task.moved", refreshSelectedTask);
      socket.off("task.deleted", handleTaskDeleted);
      socket.off("comment.created", refreshComments);
      socket.off("comment.updated", refreshComments);
      socket.off("comment.deleted", refreshComments);
      socket.off("notification.created", receiveNotification);
      active = false;
      socketProjects.filter((project) => project.canJoinRoom).forEach((project) =>
        socket.emit("room:leave", { type: "project", id: project.id }),
      );
      socketTaskIds
        .split(",")
        .filter(Boolean)
        .forEach((id) => socket.emit("room:leave", { type: "task", id }));
      disconnectSocket();
    };
  }, [activeTeamId, setWorkspaceError, socketProjects, socketTaskIds, user]);

  const canCreateTasks = canManageProjects || isTeamLead;
  const activeProject = projects.find(
    (project) => project._id === activeProjectId,
  );
  const activeTeam = teams.find((team) => team._id === activeTeamId);
  const visibleToast =
    toast ||
    (successMessage
      ? { type: "success", message: successMessage }
      : null);
  const mustChangePassword = Boolean(user?.mustChangePassword);
  const shouldShowSettings = settingsOpen || mustChangePassword;
  const finishAccountSetup = () => {
    localStorage.setItem(workspaceSetupKey(user.id), "pending");
    setSettingsOpen(false);
    setActiveNav("Overview");
    setCreateWorkspaceOpen(true);
  };
  const guideOpen =
    manuallyOpenGuide ||
    (!mustChangePassword &&
      !user.onboardingGuideCompletedAt &&
      !guideDismissed);
  const handleGuideComplete = async () => {
    await completeGuide();
    setManuallyOpenGuide(false);
    setGuideDismissed(true);
  };

  const visibleTasks = useMemo(
    () =>
      tasks.filter((task) => {
        const matchesQuery = `${task.title} ${task.project} ${task.tag}`
          .toLowerCase()
          .includes(query.toLowerCase());
        const matchesFilter =
          filter === "All tasks" || task.priority === filter;
        const matchesProject =
          !activeProjectId || task.projectId === activeProjectId;
        const matchesView = activeNav !== "My tasks" || task.isMine;
        return matchesQuery && matchesFilter && matchesProject && matchesView;
      }),
    [activeNav, activeProjectId, filter, query, tasks],
  );

  const moveTask = async (taskId, status) => {
    const previousTask = tasks.find((task) => task.id === taskId);
    if (!previousTask || previousTask.status === status) return;
    setTasks((current) =>
      current.map((task) => (task.id === taskId ? { ...task, status } : task)),
    );
    try {
      await api.moveTask(taskId, {
        status: {
          backlog: "BACKLOG",
          todo: "TODO",
          progress: "IN_PROGRESS",
          review: "REVIEW",
          done: "DONE",
        }[status],
        position: 0,
      });
      setWorkspaceError("");
    } catch (error) {
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? { ...task, status: previousTask.status }
            : task,
        ),
      );
      setWorkspaceError(error.message);
    }
  };

  const scheduleTask = async (taskId, date) => {
    try {
      await api.updateTask(taskId, { dueDate: date });
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? {
                ...task,
                dueDate: date,
                due: new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                }),
              }
            : task,
        ),
      );
      setWorkspaceError("");
      setToast({ type: "success", message: "Task scheduled." });
    } catch (error) {
      setWorkspaceError(error.message);
    }
  };

  const createTask = async (event) => {
    event.preventDefault();
    if (!taskForm.title.trim() || !taskForm.projectId) return;
    setSavingTask(true);
    try {
      const taskResponse = await api.createTask(taskForm.projectId, {
        title: taskForm.title.trim(),
        description: taskForm.description?.trim() || "",
        priority: taskForm.priority,
        assignee: taskForm.assignee || null,
        team: taskForm.team || null,
        dueDate: taskForm.dueDate || null,
        position: 0,
      });
      const project = projects.find((item) => item._id === taskForm.projectId);
      const projectIndex = Math.max(
        projects.findIndex((entry) => entry._id === taskForm.projectId),
        0,
      );
      const createdTask = mapTask(taskResponse.data, {
        project: project?.name || "Project",
        projectId: taskForm.projectId,
        index: tasks.length,
        projectIndex,
        userId: user.id,
        includeMine: true,
      });
      setTasks((current) => [
        ...current.filter((task) => task.id !== createdTask.id),
        createdTask,
      ]);
      setTaskForm((current) => ({
        ...current,
        title: "",
        description: "",
        assignee: "",
        team: "",
        dueDate: "",
      }));
      setTaskModalOpen(false);
      setWorkspaceError("");
      setToast({ type: "success", message: "Task created." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingTask(false);
    }
  };

  const createAdmin = async (event) => {
    event.preventDefault();
    const teamId = activeTeamId;
    if (
      !adminForm.name.trim() ||
      !adminForm.email.trim() ||
      !adminForm.password ||
      !teamId
    )
      return;
    setSavingOwnerAction(true);
    try {
      const response = await api.addMember(teamId, {
        ...adminForm,
        name: adminForm.name.trim(),
        email: adminForm.email.trim(),
        role: "ADMIN",
      });
      setTeamMembers(response.data?.members || response.data || []);
      setAdminForm({ name: "", email: "", password: "" });
      setAdminModalOpen(false);
      setWorkspaceError("");
      setToast({ type: "success", message: "Admin added to the team." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };

  const openProjectCreate = () => {
    setEditingProject(null);
    setProjectForm({ name: "", description: "" });
    setProjectModalOpen(true);
  };
  const openProjectEditor = (project) => {
    setEditingProject(project);
    setProjectForm({
      name: project.name,
      description: project.description || "",
    });
    setProjectModalOpen(true);
  };
  const saveProject = async (event) => {
    event.preventDefault();
    const teamId = activeTeamId;
    if (!projectForm.name.trim() || (!teamId && !editingProject)) return;
    setSavingOwnerAction(true);
    try {
      if (editingProject) {
        const response = await api.updateProject(editingProject._id, {
          name: projectForm.name.trim(),
          description: projectForm.description.trim(),
        });
        setProjects((current) =>
          current.map((project) =>
            project._id === editingProject._id ? response.data : project,
          ),
        );
        setTasks((current) =>
          current.map((task) =>
            task.projectId === editingProject._id
              ? { ...task, project: response.data.name }
              : task,
          ),
        );
        setToast({ type: "success", message: "Project updated." });
      } else {
        const response = await api.createProject({
          teamId,
          name: projectForm.name.trim(),
          description: projectForm.description.trim(),
          status: "PLANNING",
        });
        setProjects((current) => [response.data, ...current]);
        setActiveProjectId(response.data._id);
        setTaskForm((current) => ({
          ...current,
          projectId: response.data._id,
        }));
        setToast({ type: "success", message: "Project created." });
      }
      setProjectForm({ name: "", description: "" });
      setProjectModalOpen(false);
      setEditingProject(null);
      setWorkspaceError("");
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };
  const deleteProject = async (project) => {
    if (
      !window.confirm(
        `Delete "${project.name}" and all of its tasks, comments, and activity?`,
      )
    )
      return;
    setSavingOwnerAction(true);
    try {
      await api.deleteProject(project._id);
      setProjects((current) =>
        current.filter((entry) => entry._id !== project._id),
      );
      setTasks((current) =>
        current.filter((task) => task.projectId !== project._id),
      );
      setActiveProjectId((current) =>
        current === project._id ? "" : current,
      );
      setTaskForm((current) => ({
        ...current,
        projectId:
          current.projectId === project._id
            ? projects.find((entry) => entry._id !== project._id)?._id || ""
            : current.projectId,
      }));
      setWorkspaceError("");
      setToast({ type: "success", message: "Project deleted." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };

  const createMember = async (event) => {
    event.preventDefault();
    const teamId = activeTeamId;
    if (
      !teamId ||
      !memberForm.name.trim() ||
      !memberForm.email.trim() ||
      !memberForm.password
    )
      return;
    setSavingOwnerAction(true);
    try {
      const response = await api.addMember(teamId, {
        ...memberForm,
        name: memberForm.name.trim(),
        email: memberForm.email.trim(),
      });
      setTeamMembers(response.data?.members || response.data || []);
      setMemberForm({ name: "", email: "", password: "", role: "MEMBER" });
      setMemberModalOpen(false);
      setWorkspaceError("");
      setToast({ type: "success", message: "Team member added." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };

  const inviteWorkspaceMember = async (event) => {
    event.preventDefault();
    const teamId = activeTeamId;
    if (!teamId || !workspaceInviteEmail.trim()) return;
    setSavingOwnerAction(true);
    try {
      const response = await api.createWorkspaceInvitation(teamId, {
        email: workspaceInviteEmail.trim(),
        role: workspaceInviteRole,
      });
      setWorkspaceInviteUrl(response.data.invitationUrl);
      setWorkspaceInviteEmailSent(response.data.emailSent);
      setWorkspaceInviteCopied(false);
      setWorkspaceError("");
      setToast({
        type: "success",
        message: response.data.emailSent
          ? "Invitation email sent."
          : "Invitation created. Copy the secure link to share.",
      });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };
  const copyWorkspaceInvite = async () => {
    try {
      await navigator.clipboard.writeText(workspaceInviteUrl);
      setWorkspaceInviteCopied(true);
      setToast({ type: "success", message: "Invitation link copied." });
    } catch {
      setWorkspaceInviteCopied(false);
      setWorkspaceError("Copy is unavailable. Select the invitation link to copy it.");
    }
  };

  const inviteToProject = async (event) => {
    event.preventDefault();
    if (!inviteEmail.trim() || !taskForm.projectId) return;
    setSavingOwnerAction(true);
    try {
      await api.inviteToProject(
        taskForm.projectId,
        inviteEmail.trim(),
        inviteRole,
      );
      setInviteEmail("");
      setInviteRole("MEMBER");
      setInviteModalOpen(false);
      setWorkspaceError("");
      setToast({ type: "success", message: "Project invitation sent." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingOwnerAction(false);
    }
  };

  const changeMemberRole = async (userId, role) => {
    try {
      const teamId = activeTeamId;
      const response = await api.updateMemberRole(teamId, userId, { role });
      setTeamMembers((members) =>
        members.map((member) =>
          (member.user?._id || member.user) === userId
            ? { ...member, role: response.data.role }
            : member,
        ),
      );
      setWorkspaceError("");
      setToast({ type: "success", message: "Member role updated." });
    } catch (error) {
      setWorkspaceError(error.message);
    }
  };

  const openTaskDetails = async (taskId) => {
    setTaskDetailsLoading(true);
    setSelectedTask({ _id: taskId });
    try {
      const [taskResponse, commentsResponse, activityResponse] =
        await Promise.all([
          api.task(taskId),
          api.comments(taskId),
          api.taskActivity(taskId),
        ]);
      setSelectedTask(taskResponse.data);
      setTaskComments(commentsResponse.data || []);
      setTaskActivity(activityResponse.data || []);
    } catch (error) {
      setWorkspaceError(error.message);
      setSelectedTask(null);
    } finally {
      setTaskDetailsLoading(false);
    }
  };

  const addTaskComment = async (event) => {
    event.preventDefault();
    if (!commentDraft.trim() || !selectedTask?._id) return;
    setSavingComment(true);
    try {
      const response = await api.addComment(
        selectedTask._id,
        commentDraft.trim(),
      );
      setTaskComments((current) => [...current, response.data]);
      setCommentDraft("");
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingComment(false);
    }
  };
  const deleteTaskComment = async (comment) => {
    if (!window.confirm("Delete this comment?")) return;
    setDeletingCommentId(comment._id);
    try {
      await api.deleteComment(comment._id);
      setTaskComments((current) =>
        current.filter((entry) => entry._id !== comment._id),
      );
      setWorkspaceError("");
      setToast({ type: "success", message: "Comment deleted." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setDeletingCommentId("");
    }
  };
  const deleteSelectedTask = async () => {
    if (!selectedTask?._id || !window.confirm("Delete this task and its comments?"))
      return;
    setDeletingTask(true);
    try {
      await api.deleteTask(selectedTask._id);
      setTasks((current) =>
        current.filter((task) => task.id !== selectedTask._id),
      );
      setSelectedTask(null);
      setWorkspaceError("");
      setToast({ type: "success", message: "Task deleted." });
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setDeletingTask(false);
    }
  };

  const saveTaskEdit = async (changes) => {
    if (!selectedTask?._id) return false;
    setSavingTaskEdit(true);
    try {
      const response = await api.updateTask(selectedTask._id, changes);
      setSelectedTask(response.data);
      const projectId = String(
        response.data.project?._id || response.data.project,
      );
      const project = projects.find(
        (entry) => String(entry._id) === projectId,
      );
      setTasks((current) =>
        current.map((task, index) =>
          task.id === response.data._id
            ? mapTask(response.data, {
                project: project?.name || task.project,
                projectId,
                index,
                projectIndex: Math.max(
                  0,
                  projects.findIndex((entry) => String(entry._id) === projectId),
                ),
                userId: user.id,
                includeMine: true,
              })
            : task,
        ),
      );
      setWorkspaceError("");
      setToast({ type: "success", message: "Task updated." });
      return true;
    } catch (error) {
      setWorkspaceError(error.message);
      return false;
    } finally {
      setSavingTaskEdit(false);
    }
  };

  const submitTaskForReview = async () => {
    setSavingReview(true);
    try {
      const response = await api.submitReview(selectedTask._id);
      setSelectedTask(response.data);
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingReview(false);
    }
  };

  const requestTaskChanges = async () => {
    if (!reviewDraft.trim()) return;
    setSavingReview(true);
    try {
      const response = await api.requestChanges(
        selectedTask._id,
        reviewDraft.trim(),
      );
      setSelectedTask(response.data);
      setReviewDraft("");
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingReview(false);
    }
  };

  const approveTask = async () => {
    setSavingReview(true);
    try {
      const response = await api.approveTask(
        selectedTask._id,
        reviewDraft.trim(),
      );
      setSelectedTask(response.data);
      setReviewDraft("");
    } catch (error) {
      setWorkspaceError(error.message);
    } finally {
      setSavingReview(false);
    }
  };

  if (teamsLoading) return <WorkspaceLoader />;

  const canManagePeople = isOwner || isAdmin;
  const selectedProject = projects.find(
    (project) =>
      String(project._id) ===
      String(selectedTask?.project?._id || selectedTask?.project || ""),
  );
  const selectedTaskTeamId = String(
    selectedTask?.team?._id || selectedTask?.team || "",
  );
  const isSelectedProjectLead = selectedProject?.teamLeads?.some(
    (member) => String(member?._id || member) === user.id,
  );
  const isSelectedTaskTeamLead = workspaceTeams.some(
    (team) =>
      team._id === selectedTaskTeamId &&
      String(team.lead?._id || team.lead) === user.id,
  );
  const canReviewSelectedTask =
    canManageProjects ||
    (isTeamLead && (isSelectedProjectLead || isSelectedTaskTeamLead));
  const canDeleteSelectedTask =
    canManageProjects || (isTeamLead && isSelectedTaskTeamLead);
  const canEditSelectedTask =
    canManageProjects ||
    (isTeamLead && (isSelectedProjectLead || isSelectedTaskTeamLead)) ||
    [selectedTask?.createdBy?._id, selectedTask?.assignee?._id].some(
      (id) => String(id || "") === user.id,
    );
  const roleCounts = teamMembers.reduce(
    (counts, member) => ({
      ...counts,
      [member.role]: (counts[member.role] || 0) + 1,
    }),
    {},
  );
  const completedTaskCount = tasks.filter((task) => task.status === "done").length;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const overdueTaskCount = tasks.filter((task) => {
    if (!task.dueDate || task.status === "done") return false;
    const deadline = new Date(`${String(task.dueDate).slice(0, 10)}T00:00:00`);
    return !Number.isNaN(deadline.getTime()) && deadline < today;
  }).length;
  const visibleNavItems = navItems;

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-canvas text-ink">
      <Sidebar
        teams={teams}
        activeTeam={activeTeam}
        canManageProjects={canManageProjects}
        canManageWorkspace={canManagePeople}
        canCreateWorkspace
        createWorkspaceOpen={createWorkspaceOpen}
        onOpenCreateWorkspace={() => setCreateWorkspaceOpen(true)}
        onCloseCreateWorkspace={() => setCreateWorkspaceOpen(false)}
        visibleNavItems={visibleNavItems}
        activeNav={activeNav}
        tasks={tasks}
        projects={projects}
        settingsOpen={settingsOpen}
        mobileNavOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onSelectWorkspace={(teamId) => {
          setActiveTeamId(teamId);
          setActiveProjectId("");
          setProjects([]);
          setTeamMembers([]);
          setWorkspaceTeams([]);
          setTaskForm((current) => ({ ...current, team: "" }));
          setTasks([]);
          setTaskPagination({
            page: 0,
            limit: 100,
            hasMore: false,
            nextPage: null,
          });
          setActivityItems([]);
          localStorage.setItem(`taskforge_workspace_${user.id}`, teamId);
          setActiveNav("Overview");
          setQuery("");
          setSettingsOpen(false);
          setMobileNavOpen(false);
        }}
        onWorkspaceCreated={(team) => {
          localStorage.removeItem(workspaceSetupKey(user.id));
          setTeams((current) => [team, ...current]);
          setActiveTeamId(team._id);
          setActiveProjectId("");
          setProjects([]);
          setTeamMembers([]);
          setWorkspaceTeams([]);
          setTasks([]);
          setTaskPagination({
            page: 0,
            limit: 100,
            hasMore: false,
            nextPage: null,
          });
          setActivityItems([]);
          localStorage.setItem(`taskforge_workspace_${user.id}`, team._id);
          setActiveNav("Overview");
          setQuery("");
          setSettingsOpen(false);
          setMobileNavOpen(false);
        }}
        onWorkspaceUpdated={(team) => {
          setTeams((current) =>
            current.map((entry) => (entry._id === team._id ? team : entry)),
          );
        }}
        onChangeNav={(label) => {
          setActiveNav(label);
          if (label === "Overview") setActiveProjectId("");
          setSettingsOpen(false);
        }}
        onCreateProject={openProjectCreate}
        activeProjectId={activeProjectId}
        onSelectProject={(projectId) => {
          setActiveProjectId(projectId);
          setActiveNav("Overview");
          setSettingsOpen(false);
          setTaskForm((current) => ({ ...current, projectId }));
          setMobileNavOpen(false);
        }}
        onOpenSettings={() => {
          setSettingsOpen(true);
          setActiveNav("Settings");
        }}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <Header
          activeNav={activeNav}
          query={query}
          onQueryChange={setQuery}
          notifications={notifications}
          notificationItems={notificationItems}
          notificationOpen={notificationOpen}
          onToggleNotifications={() => setNotificationOpen((open) => !open)}
          onMarkAllRead={async () => {
            await api.markAllNotificationsRead();
            setNotifications(0);
            setNotificationItems((items) =>
              items.map((item) => ({ ...item, isRead: true })),
            );
          }}
          onNotificationClick={handleNotificationClick}
          user={user}
          roleKey={currentMember?.role || "MEMBER"}
          onOpenSettings={() => {
            setSettingsOpen(true);
            setActiveNav("Settings");
          }}
          onToggleSidebar={() => setMobileNavOpen((open) => !open)}
          logout={logout}
        />
        {visibleToast && (
          <Toast
            type={visibleToast.type}
            message={visibleToast.message}
            onDismiss={() => {
              setToast(null);
              clearSuccessMessage();
            }}
          />
        )}
        <div
          className="mx-auto max-w-[1480px] px-[clamp(16px,3vw,38px)] py-10 max-[760px]:py-7"
          data-view={activeNav === "Calendar" ? "calendar" : "overview"}
        >
          {shouldShowSettings && (
            <section className="[max-width:620px] [padding:24px] border border-line [border-radius:10px] bg-paper [box-shadow:var(--shadow)] dark:text-ink dark:border-line dark:bg-paper">
              <div className="[&_p]:text-muted [&_p]:[font-size:11px] [&_p]:[margin:8px_0_0] flex justify-between items-center [&_h2]:[margin:0] [&_h2]:[font:600_17px_'Space_Grotesk'] [&_h2]:[letter-spacing:-0.3px] dark:[&_p]:text-muted">
                <div>
                  <p className="[font-size:10px] uppercase [letter-spacing:0.12em] text-coral font-bold [margin:0_0_9px]">
                    ACCOUNT
                  </p>
                  <h2>
                    {mustChangePassword
                      ? "Password update required"
                      : "Settings"}
                  </h2>
                  <p>
                    {mustChangePassword
                      ? "Change your temporary password to continue."
                      : "Manage your account and security."}
                  </p>
                </div>
                {!mustChangePassword && (
                  <button
                    className="relative grid place-items-center border-0 [background:transparent] [color:#9b999b]"
                    onClick={() => {
                      setSettingsOpen(false);
                      setActiveNav("Overview");
                    }}
                    aria-label="Close settings"
                  >
                    ×
                  </button>
                )}
              </div>
              <div className="flex items-center [gap:12px] [margin:28px_0] [padding-top:20px] [border-top:1px_solid_var(--line)] [&_strong]:block [&_span]:block [&_strong]:[font-size:13px] [&_span]:[margin-top:4px] [&_span]:text-muted [&_span]:[font-size:10px] dark:border-line dark:[background:#202328]">
                <div className="[width:27px] [height:27px] inline-grid place-items-center rounded-full [font-size:9px] font-bold shrink-0    [color:#995349] [background:#f8c1b8] [width:44px] [height:44px] [font-size:13px]">
                  {user.name.slice(0, 2).toUpperCase()}
                </div>
                <div>
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                </div>
              </div>
              <PasswordSettings
                finishSetup={mustChangePassword}
                onSetupComplete={finishAccountSetup}
              />
              {!mustChangePassword && (
                <section className="mb-5 border-t border-line pt-5 dark:border-line">
                  <h3 className="m-0 font-display text-base font-semibold text-ink">
                    TaskForge user guide
                  </h3>
                  <p className="mb-4 mt-1.5 text-sm text-muted">
                    Take a quick tour of the tools available in your workspace.
                  </p>
                  <button
                    type="button"
                    className="min-h-11 rounded-lg border border-line bg-paper px-4 py-2.5 text-sm font-semibold text-ink hover:border-coral dark:border-line dark:bg-paper"
                    onClick={() => setManuallyOpenGuide(true)}
                  >
                    Open user guide
                  </button>
                </section>
              )}
              <button
                className="action-button [color:#fff] bg-navy [box-shadow:0_4px_10px_rgba(36,_44,_61,_0.17)] [margin-top:4px]"
                onClick={logout}
              >
                Log out of taskforge
              </button>
            </section>
          )}
          {!shouldShowSettings && (
            <>
              <section className="flex justify-between items-end [margin-bottom:32px] [&_h1]:[margin:0] [&_h1]:[font:600_28px_'Space_Grotesk',_sans-serif] [&_h1]:[letter-spacing:-0.8px] [&_h1_span]:text-coral [&_h1_span]:[font-size:22px] max-[760px]:items-start max-[760px]:[gap:20px] max-[760px]:flex-col max-[420px]:[&_h1]:[font-size:24px] [[data-view=calendar]_&]:[display:none]">
                <div>
                  <p className="[font-size:10px] uppercase [letter-spacing:0.12em] text-coral font-bold [margin:0_0_9px]">
                    {isOwner
                      ? "OWNER CONTROL CENTER"
                      : isAdmin
                        ? "ADMIN WORKSPACE"
                        : "TEAM WORKSPACE"}
                  </p>
                  <h1>
                    Good morning, {user.name.split(" ")[0]} <span>✦</span>
                  </h1>
                  <p className="text-muted [font-size:11px] [margin:8px_0_0] dark:text-muted">
                    {isOwner
                      ? "Manage the team, projects, and every task in one place."
                      : isAdmin
                        ? "Coordinate members, projects, and assigned work."
                        : "Here's what's happening across your workspace."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Dropdown
                    label="Create"
                    align="right"
                    trigger={({ open, onToggle, triggerRef }) => (
                      <button
                        ref={triggerRef}
                        type="button"
                        className="flex min-h-10 items-center gap-2 rounded-lg border border-line bg-paper px-3 text-sm font-semibold text-ink hover:border-coral"
                        aria-haspopup="menu"
                        aria-expanded={open}
                        onClick={onToggle}
                      >
                        <Plus size={16} /> Create <ChevronDown size={14} />
                      </button>
                    )}
                  >
                    {canManagePeople && (
                      <>
                        <p className="px-2.5 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-muted">
                          People
                        </p>
                        {canManageProjects && (
                          <button
                            type="button"
                            role="menuitem"
                            className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                            onClick={() => setAdminModalOpen(true)}
                          >
                            Create admin
                          </button>
                        )}
                        <button
                          type="button"
                          role="menuitem"
                          className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                          onClick={() => {
                            setMemberForm((form) => ({
                              ...form,
                              role: "TEAM_LEAD",
                            }));
                            setMemberModalOpen(true);
                          }}
                        >
                          Create team lead
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                          onClick={() => {
                            setMemberForm((form) => ({
                              ...form,
                              role: "MEMBER",
                            }));
                            setMemberModalOpen(true);
                          }}
                        >
                          Create member
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                          onClick={() => {
                            setWorkspaceInviteUrl("");
                            setWorkspaceInviteEmailSent(false);
                            setWorkspaceInviteOpen(true);
                          }}
                        >
                          Invite workspace member
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                          onClick={() => setInviteModalOpen(true)}
                        >
                          Invite to project
                        </button>
                      </>
                    )}
                    {(canManagePeople || isTeamLead) && (
                      <button
                        type="button"
                        role="menuitem"
                        className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                        onClick={() => setWorkspaceTeamsOpen(true)}
                      >
                        {canManagePeople
                          ? "Manage workspace teams"
                          : "Manage my teams"}
                      </button>
                    )}
                    <p className="px-2.5 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-muted">
                      Work
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                      onClick={() => setCreateWorkspaceOpen(true)}
                    >
                      Create workspace
                    </button>
                    {canManageProjects && (
                      <button
                        type="button"
                        role="menuitem"
                        className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                        onClick={openProjectCreate}
                      >
                        Create project
                      </button>
                    )}
                    {projects.length > 0 && canCreateTasks && (
                      <button
                        type="button"
                        role="menuitem"
                        className="w-full rounded-md px-2.5 py-2 text-left text-sm text-ink hover:bg-canvas"
                        onClick={() => setTaskModalOpen(true)}
                      >
                        Create task
                      </button>
                    )}
                  </Dropdown>
                  {projects.length > 0 && canCreateTasks && (
                    <button
                      type="button"
                      className="flex min-h-10 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-semibold text-white shadow-[var(--shadow-card)] hover:opacity-90"
                      onClick={() => setTaskModalOpen(true)}
                    >
                      <CirclePlus size={17} /> New task
                    </button>
                  )}
                </div>
              </section>
              <SummaryCards
                totalTaskCount={tasks.length}
                completedCount={completedTaskCount}
                pendingCount={tasks.length - completedTaskCount}
                overdueCount={overdueTaskCount}
                memberCount={teamMembers.length}
                teamCount={workspaceTeams.length}
              />
              {canManagePeople && (
                <TeamPermissions
                  teamMembers={teamMembers}
                  userId={user.id}
                  isOwner={isOwner}
                  formatRole={formatRole}
                  onChangeMemberRole={changeMemberRole}
                />
              )}
              <div className="[&_p]:text-muted [&_p]:[font-size:11px] [&_p]:[margin:8px_0_0] flex justify-between items-center [&_h2]:[margin:0] [&_h2]:[font:600_17px_'Space_Grotesk'] [&_h2]:[letter-spacing:-0.3px] [[data-view=calendar]_&]:[display:none]">
                <div>
                  <h2>
                    {activeProject?.name || "My workspace"}
                  </h2>
                  <p>Keep an eye on the work that needs your attention.</p>
                </div>
                <div
                  className="flex border border-line [border-radius:6px] [padding:2px]"
                  role="group"
                  aria-label="Task view"
                >
                  <button
                    type="button"
                    className={`rounded px-2 py-[6px] ${viewMode === "Board" ? "bg-coral/10 text-ink" : "text-muted hover:text-ink"}`}
                    aria-label="Board view"
                    aria-pressed={viewMode === "Board"}
                    onClick={() => setViewMode("Board")}
                  >
                    <LayoutGrid size={16} />
                  </button>
                  <button
                    type="button"
                    className={`rounded px-2 py-[6px] ${viewMode === "List" ? "bg-coral/10 text-ink" : "text-muted hover:text-ink"}`}
                    aria-label="List view"
                    aria-pressed={viewMode === "List"}
                    onClick={() => setViewMode("List")}
                  >
                    <ListTodo size={16} />
                  </button>
                </div>
              </div>
              {activeProject && canManageProjects && (
                <div className="mb-3 flex justify-end gap-2">
                  <button
                    type="button"
                    className="action-button border border-line"
                    disabled={savingOwnerAction}
                    onClick={() => openProjectEditor(activeProject)}
                  >
                    Edit project
                  </button>
                  <button
                    type="button"
                    className="action-button border border-line text-rose-700"
                    disabled={savingOwnerAction}
                    onClick={() => deleteProject(activeProject)}
                  >
                    Delete project
                  </button>
                </div>
              )}
              <section className="my-4 flex items-center justify-between gap-3 [[data-view=calendar]_&]:hidden">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-2 text-sm font-medium text-muted">
                    <Filter size={15} aria-hidden="true" /> Priority
                  </span>
                  <Select
                    className="min-w-[132px]"
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                    aria-label="Filter tasks by priority"
                  >
                    <option>All tasks</option>
                    <option>Critical</option>
                    <option>High</option>
                    <option>Medium</option>
                    <option>Low</option>
                  </Select>
                  <span className="text-sm text-muted">
                    {visibleTasks.length} tasks
                  </span>
                </div>
              </section>
              {workspaceError && (
                <p
                  className="[margin:14px_0] [padding:10px_12px] [border-radius:6px] [color:#a94c43] [background:#fff0ed] [font-size:10px] [[data-view=calendar]_&]:[display:none]"
                  role="alert"
                >
                  {workspaceError}
                </p>
              )}
              {activeNav === "Calendar" && (
                <TaskCalendar
                  tasks={visibleTasks}
                  onOpenTask={openTaskDetails}
                  onScheduleTask={scheduleTask}
                  onCreateTask={() => setTaskModalOpen(true)}
                  hasProjects={projects.length > 0}
                  canScheduleTasks={canCreateTasks}
                  canCreateTask={canCreateTasks}
                  weekStartsOn={activeTeam?.settings?.weekStartsOn ?? 1}
                  error={workspaceError}
                />
              )}
              {viewMode === "Board" ? (
                <TaskBoard
                  columns={columns}
                  tasks={visibleTasks}
                  onOpenTask={openTaskDetails}
                  onMoveTask={moveTask}
                  onAddTask={() => setTaskModalOpen(true)}
                  hasProjects={projects.length > 0}
                  hasWorkspace={Boolean(activeTeamId)}
                  canManageProjects={canManageProjects}
                  canCreateTask={canCreateTasks}
                  canCompleteTasks={canManageProjects}
                  totalTaskCount={tasks.length}
                  onCreateProject={openProjectCreate}
                />
              ) : (
                <TaskList
                  tasks={visibleTasks}
                  onOpenTask={openTaskDetails}
                  onMoveTask={moveTask}
                  canCompleteTasks={canManageProjects}
                />
              )}
              {taskPagination.hasMore && activeNav !== "Calendar" && (
                <div className="my-4 flex justify-center">
                  <button
                    type="button"
                    className="action-button border border-line"
                    disabled={loadingMoreTasks}
                    onClick={loadMoreTasks}
                  >
                    {loadingMoreTasks ? "Loading tasks..." : "Load more tasks"}
                  </button>
                </div>
              )}
              <div className="my-4 [[data-view=calendar]_&]:hidden">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 rounded-lg border border-line bg-paper px-4 py-3 text-left text-ink shadow-[var(--shadow-card)] hover:border-coral"
                  onClick={() => setMembersOpen(true)}
                >
                  <Users size={16} aria-hidden="true" />
                  <span className="flex-1">
                    <strong className="block text-sm">Team members</strong>
                    <small className="mt-0.5 block text-xs text-muted">
                      {teamMembers.length} people in this workspace
                    </small>
                  </span>
                  <ChevronDown size={15} className="text-muted" />
                </button>
              </div>
              {isOwner && (
                <div className="mb-5 flex flex-wrap gap-2 [[data-view=calendar]_&]:hidden">
                  {[
                    ["OWNER", "Owners"],
                    ["ADMIN", "Admins"],
                    ["TEAM_LEAD", "Team Leads"],
                    ["MEMBER", "Members"],
                  ].map(([role, label]) => (
                    <span
                      className="rounded-lg border border-line bg-paper px-3 py-2 text-xs text-muted"
                      key={role}
                    >
                      <b className="mr-1 text-sm text-ink">
                        {roleCounts[role] || 0}
                      </b>{" "}
                      {label}
                    </span>
                  ))}
                </div>
              )}
              <DashboardInsights
                canManageProjects={canManageProjects}
                activityItems={activityItems}
                projects={projects}
                tasks={tasks}
                onCreateProject={openProjectCreate}
                onOpenMembers={() => setMembersOpen(true)}
                onViewActivity={openRecentActivity}
              />
              {taskModalOpen && (
                <CreateTaskModal
                  onClose={() => setTaskModalOpen(false)}
                  onSubmit={createTask}
                  saving={savingTask}
                  taskForm={taskForm}
                  setTaskForm={setTaskForm}
                  projects={projects}
                  teamMembers={teamMembers}
                  workspaceTeams={workspaceTeams}
                  isTeamLead={isTeamLead}
                />
              )}
              {adminModalOpen && (
                <CreateAdminModal
                  onClose={() => setAdminModalOpen(false)}
                  onSubmit={createAdmin}
                  saving={savingOwnerAction}
                  adminForm={adminForm}
                  setAdminForm={setAdminForm}
                />
              )}
              {memberModalOpen && (
                <CreateMemberModal
                  onClose={() => setMemberModalOpen(false)}
                  onSubmit={createMember}
                  saving={savingOwnerAction}
                  memberForm={memberForm}
                  setMemberForm={setMemberForm}
                />
              )}
              {workspaceInviteOpen && (
                <InviteWorkspaceMemberModal
                  onClose={() => setWorkspaceInviteOpen(false)}
                  onSubmit={inviteWorkspaceMember}
                  saving={savingOwnerAction}
                  email={workspaceInviteEmail}
                  setEmail={(value) => {
                    setWorkspaceInviteEmail(value);
                    setWorkspaceInviteUrl("");
                  }}
                  role={workspaceInviteRole}
                  setRole={(value) => {
                    setWorkspaceInviteRole(value);
                    setWorkspaceInviteUrl("");
                  }}
                  isOwner={isOwner}
                  invitationUrl={workspaceInviteUrl}
                  emailSent={workspaceInviteEmailSent}
                  copied={workspaceInviteCopied}
                  onCopy={copyWorkspaceInvite}
                />
              )}
              {inviteModalOpen && (
                <InviteToProjectModal
                  onClose={() => setInviteModalOpen(false)}
                  onSubmit={inviteToProject}
                  saving={savingOwnerAction}
                  taskForm={taskForm}
                  setTaskForm={setTaskForm}
                  projects={projects}
                  inviteEmail={inviteEmail}
                  setInviteEmail={setInviteEmail}
                  inviteRole={inviteRole}
                  setInviteRole={setInviteRole}
                />
              )}
              {projectModalOpen && (
                <CreateProjectModal
                  onClose={() => {
                    setProjectModalOpen(false);
                    setEditingProject(null);
                  }}
                  onSubmit={saveProject}
                  saving={savingOwnerAction}
                  projectForm={projectForm}
                  setProjectForm={setProjectForm}
                  editingProject={editingProject}
                />
              )}
              {selectedTask && (
                <TaskDetailsModal
                  selectedTask={selectedTask}
                  loading={taskDetailsLoading}
                  comments={taskComments}
                  activity={taskActivity}
                  commentDraft={commentDraft}
                  setCommentDraft={setCommentDraft}
                  savingComment={savingComment}
                  onAddComment={addTaskComment}
                  currentUserId={user.id}
                  canDeleteTask={canDeleteSelectedTask}
                  canEditTask={canEditSelectedTask}
                  deletingTask={deletingTask}
                  onDeleteTask={deleteSelectedTask}
                  savingTaskEdit={savingTaskEdit}
                  onSaveTask={saveTaskEdit}
                  deletingCommentId={deletingCommentId}
                  onDeleteComment={deleteTaskComment}
                  onClose={() => setSelectedTask(null)}
                />
              )}
              {activityOpen && (
                <ActivityModal
                  activityItems={activityItems}
                  onClose={() => setActivityOpen(false)}
                />
              )}
              {membersOpen && (
                <TeamMembersModal
                  members={teamMembers}
                  teamId={activeTeamId}
                  currentUserId={user.id}
                  isOwner={isOwner}
                  isAdmin={isAdmin}
                  onMemberRemoved={(memberId) => {
                    setTeamMembers((current) =>
                      current.filter(
                        (member) =>
                          (member.user?._id || member.user) !== memberId,
                      ),
                    );
                    api.workspaceTeams(activeTeamId)
                      .then((response) =>
                        setWorkspaceTeams(response.data || []),
                      )
                      .catch((error) => setWorkspaceError(error.message));
                    setToast({
                      type: "success",
                      message: "Member removed from the workspace.",
                    });
                  }}
                  onClose={() => setMembersOpen(false)}
                />
              )}
              {workspaceTeamsOpen && activeTeamId && (
                <WorkspaceTeamsModal
                  workspaceId={activeTeamId}
                  currentUserId={user.id}
                  role={currentMember?.role || "MEMBER"}
                  members={teamMembers}
                  tasks={tasks}
                  onClose={() => {
                    setWorkspaceTeamsOpen(false);
                    api.workspaceTeams(activeTeamId)
                      .then((response) => setWorkspaceTeams(response.data || []))
                      .catch((error) => setWorkspaceError(error.message));
                  }}
                />
              )}
            </>
          )}
          {selectedTask && !taskDetailsLoading && (
            <ReviewWorkflowPanel
              selectedTask={selectedTask}
              canReview={canReviewSelectedTask}
              userId={user.id}
              saving={savingReview}
              reviewDraft={reviewDraft}
              setReviewDraft={setReviewDraft}
              onRequestChanges={requestTaskChanges}
              onApprove={approveTask}
              onSubmitForReview={submitTaskForReview}
            />
          )}
        </div>
        <footer className="mt-auto border-t border-line px-[clamp(16px,3vw,38px)] py-4 text-center text-xs text-muted">
          Developed by{" "}
          <a
            href="https://hamthy.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-ink hover:text-coral"
          >
            hamthy.dev
          </a>
        </footer>
      </main>
      {guideOpen && (
        <UserGuide
          onComplete={handleGuideComplete}
          onSkip={handleGuideComplete}
        />
      )}
    </div>
  );
}

export default App;
