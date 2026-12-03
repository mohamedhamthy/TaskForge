import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import http from "node:http";
import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "./models/User.js";
import Team from "./models/Team.js";
import Project from "./models/Project.js";
import Task from "./models/Task.js";
import { connectDatabase } from "./config/db.js";
import { canAccessProject, canAccessTask } from "./middleware/membership.js";
import authRoutes from "./routes/auth.js";
import teamRoutes from "./routes/teams.js";
import projectRoutes from "./routes/projects.js";
import taskRoutes from "./routes/tasks.js";
import commentRoutes from "./routes/comments.js";
import notificationRoutes from "./routes/notifications.js";
import activityRoutes from "./routes/activity.js";
import workspaceTeamRoutes from "./routes/workspaceTeams.js";
import workspaceInvitationRoutes from "./routes/workspaceInvitations.js";
import invitationRoutes from "./routes/invitations.js";

const nodeEnv = process.env.NODE_ENV || "development";
const jwtSecret = process.env.JWT_SECRET?.trim();
if (!process.env.MONGODB_URI?.trim()) {
  throw new Error("MONGODB_URI is required");
}
if (!jwtSecret) throw new Error("JWT_SECRET is required");
if (
  nodeEnv === "production" &&
  (jwtSecret.length < 32 ||
    /replace|change[-_ ]?this|local[-_ ]?development|your[-_ ]?/i.test(
      jwtSecret,
    ))
) {
  throw new Error("JWT_SECRET must be a unique secret of at least 32 characters");
}

function parsePort(value) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535");
  }
  return port;
}

function parseClientOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("CLIENT_ORIGIN must contain valid origin URLs");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    (nodeEnv === "production" && url.protocol !== "https:")
  ) {
    throw new Error("CLIENT_ORIGIN must contain valid frontend origins");
  }
  return url.origin;
}

const configuredOrigins = (
  process.env.CLIENT_ORIGIN ||
  (nodeEnv === "production"
    ? ""
    : "http://localhost:5173,http://127.0.0.1:5173")
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
if (nodeEnv === "production" && configuredOrigins.length === 0) {
  throw new Error("CLIENT_ORIGIN is required in production");
}
if (
  nodeEnv === "production" &&
  (!process.env.SMTP_HOST?.trim() || !process.env.SMTP_FROM?.trim())
) {
  throw new Error("SMTP_HOST and SMTP_FROM are required in production");
}
const allowedOrigins = new Set(configuredOrigins.map(parseClientOrigin));
const corsOptions = {
  origin: (origin, callback) =>
    callback(null, !origin || allowedOrigins.has(origin)),
  credentials: true,
};
const port = parsePort(process.env.PORT || 5000);
const app = express();
const trustedProxies = (process.env.TRUSTED_PROXIES || "")
  .split(",")
  .map((proxy) => proxy.trim())
  .filter(Boolean);
if (trustedProxies.length) app.set("trust proxy", trustedProxies);
app.use(helmet());
app.use(cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(
  "/api/auth/login",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: {
      success: false,
      message: "Too many unsuccessful login attempts. Try again later.",
    },
  }),
);
app.use(
  "/api/auth/register",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many registration attempts. Try again later.",
    },
  }),
);
app.use(
  "/api/auth/email-verification/resend",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many verification email requests. Try again later.",
    },
  }),
);
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});
app.get("/api/health", (req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({
    success: ready,
    service: "taskforge-api",
    timestamp: new Date().toISOString(),
  });
});
app.use("/api/auth", authRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/workspaces/:workspaceId/teams", workspaceTeamRoutes);
app.use("/api/workspaces/:workspaceId/invitations", workspaceInvitationRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/projects", projectRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/comments", commentRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/activity", activityRoutes);
app.use((req, res) =>
  res.status(404).json({ success: false, message: "Route not found" }),
);
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status =
    error.status ||
    (error.code === 11000
      ? 409
      : error.name === "ValidationError"
        ? 422
        : error.name === "CastError" || error.type === "entity.parse.failed"
          ? 400
          : 500);
  if (status >= 500) console.error("Request failed:", error.name);
  res.status(status).json({
    success: false,
    message:
      error.code === 11000
        ? "A record with this value already exists"
        : nodeEnv === "production"
          ? "Internal server error"
          : error.message,
  });
});

const httpServer = http.createServer(app);
const io = new Server(httpServer, { cors: corsOptions });
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Authentication required"));
  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    return next(new Error("Invalid socket token"));
  }
  void User.findById(payload.userId)
    .select("tokenVersion mustChangePassword emailVerifiedAt")
    .then((user) => {
      if (
        !user ||
        payload.tokenVersion !== user.tokenVersion ||
        user.mustChangePassword ||
        !user.emailVerifiedAt
      )
        return next(new Error("Invalid socket token"));
      socket.userId = user._id.toString();
      next();
    })
    .catch((error) => {
      console.error("Socket authentication failed:", error.name);
      next(new Error("Socket authentication failed"));
    });
});
io.on("connection", (socket) => {
  socket.join(`user:${socket.userId}`);
  socket.on("room:join", (request = {}, acknowledge) => {
    void (async () => {
      if (!request || typeof request !== "object" || Array.isArray(request)) {
        acknowledge?.({ success: false });
        return;
      }
      const { type, id } = request;
      if (
        !["team", "project", "task"].includes(type) ||
        typeof id !== "string" ||
        !mongoose.isValidObjectId(id)
      ) {
        acknowledge?.({ success: false });
        return;
      }

      let teamId = id;
      if (type === "project") {
        const project = await Project.findById(id).select(
          "team members teamLeads",
        );
        if (!project) {
          socket.emit("room:access_denied", { type, id });
          acknowledge?.({ success: false });
          return;
        }
        teamId = project.team.toString();
        const team = await Team.findById(teamId);
        const membership = team?.members.find(
          (member) => member.user.toString() === socket.userId,
        );
        const isAuthorized =
          membership &&
          (await canAccessProject({
            project,
            team,
            membership,
            user: { _id: new mongoose.Types.ObjectId(socket.userId) },
          }));
        if (!isAuthorized) {
          socket.emit("room:access_denied", { type, id });
          acknowledge?.({ success: false });
          return;
        }
      } else if (type === "task") {
        const task = await Task.findById(id).select("project team assignee");
        const project = task
          ? await Project.findById(task.project).select("team teamLeads")
          : null;
        const team = project ? await Team.findById(project.team) : null;
        const membership = team?.members.find(
          (member) => member.user.toString() === socket.userId,
        );
        if (
          !task ||
          !project ||
          !team ||
          !membership ||
          !(await canAccessTask({
            task,
            project,
            team,
            membership,
            user: { _id: new mongoose.Types.ObjectId(socket.userId) },
          }))
        ) {
          socket.emit("room:access_denied", { type, id });
          acknowledge?.({ success: false });
          return;
        }
        teamId = team._id.toString();
      }

      if (
        type === "team" &&
        !(await Team.exists({
          _id: teamId,
          "members.user": socket.userId,
        }))
      ) {
        socket.emit("room:access_denied", { type, id });
        acknowledge?.({ success: false });
        return;
      }
      await socket.join(`${type}:${id}`);
      acknowledge?.({ success: true });
    })().catch((error) => {
      console.error("Socket room authorization failed:", error.name);
      socket.emit("room:access_denied", {
        type: typeof request?.type === "string" ? request.type : "",
        id: typeof request?.id === "string" ? request.id : "",
      });
      acknowledge?.({ success: false });
    });
  });
  socket.on("room:leave", (request = {}) => {
    if (
      !request ||
      typeof request !== "object" ||
      Array.isArray(request) ||
      !["team", "project", "task"].includes(request.type) ||
      typeof request.id !== "string" ||
      !mongoose.isValidObjectId(request.id)
    )
      return;
    socket.leave(`${request.type}:${request.id}`);
  });
});
app.set("io", io);

mongoose.connection.on("error", (error) => {
  console.error("MongoDB connection error:", error.name);
});
mongoose.connection.on("disconnected", () => {
  console.error("MongoDB connection lost");
});

let shuttingDown = false;
async function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  const timeout = setTimeout(() => {
    console.error("Graceful shutdown timed out");
    process.exit(1);
  }, 10000);
  timeout.unref();

  try {
    await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
  } catch (error) {
    console.error("Shutdown failed:", error.name);
    exitCode = 1;
  } finally {
    clearTimeout(timeout);
    process.exitCode = exitCode;
  }
}

process.on("uncaughtException", (error) => {
  console.error("Uncaught exception:", error.name);
  void shutdown(1);
});
process.on("unhandledRejection", (reason) => {
  console.error(
    "Unhandled promise rejection:",
    reason instanceof Error ? reason.name : typeof reason,
  );
  void shutdown(1);
});
process.on("SIGTERM", () => void shutdown(0));
process.on("SIGINT", () => void shutdown(0));

try {
  await connectDatabase();
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`TaskForge API listening on port ${port}`);
  });
} catch (error) {
  console.error("TaskForge failed to start:", error.name);
  try {
    await mongoose.disconnect();
  } catch (disconnectError) {
    console.error("MongoDB cleanup failed:", disconnectError.name);
  }
  process.exitCode = 1;
}
