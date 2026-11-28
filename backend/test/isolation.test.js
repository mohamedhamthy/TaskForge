import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import Invitation from "../src/models/Invitation.js";
import jwt from "jsonwebtoken";
import { io } from "socket.io-client";
import { after, test } from "node:test";

const backendDirectory = fileURLToPath(new URL("../", import.meta.url));
const databaseName = `taskforge_test_${process.pid}_${randomBytes(4).toString("hex")}`;
const databaseUri = `mongodb://127.0.0.1:27017/${databaseName}`;
const jwtSecret = randomBytes(48).toString("base64url");
let apiProcess;

async function unusedPort() {
  const listener = createServer();
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) =>
    listener.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function stopServer() {
  if (!apiProcess || apiProcess.exitCode !== null) return;
  apiProcess.kill("SIGTERM");
  await Promise.race([
    once(apiProcess, "exit"),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
}

after(async () => {
  await stopServer();
  await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 3000 });
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test(
  "registration, workspace ownership, and project APIs isolate two users",
  { timeout: 30000 },
  async () => {
    const port = await unusedPort();
    const baseUrl = `http://127.0.0.1:${port}/api`;
    const socketUrl = `http://127.0.0.1:${port}`;
    const output = [];
    apiProcess = spawn(process.execPath, ["src/server.js"], {
      cwd: backendDirectory,
      env: {
        ...process.env,
        MONGODB_URI: databaseUri,
        JWT_SECRET: jwtSecret,
        NODE_ENV: "test",
        PORT: String(port),
        CLIENT_ORIGIN: "http://127.0.0.1:5173",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    apiProcess.stdout.on("data", (chunk) => output.push(chunk.toString()));
    apiProcess.stderr.on("data", (chunk) => output.push(chunk.toString()));

    let ready = false;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (apiProcess.exitCode !== null)
        throw new Error(`API startup failed:\n${output.join("")}`);
      try {
        const response = await fetch(`${baseUrl}/health`);
        if (response.ok) {
          ready = true;
          break;
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    assert.ok(ready, `API did not start:\n${output.join("")}`);

    const request = async (path, { method = "GET", token, body } = {}) => {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        response,
        payload:
          response.status === 204 ? null : await response.json(),
      };
    };
    const register = (name, email) =>
      request("/auth/register", {
        method: "POST",
        body: {
          name,
          email,
          password: "StrongPassword9!",
          confirmPassword: "StrongPassword9!",
        },
      });
    const login = (email, password = "StrongPassword9!") =>
      request("/auth/login", {
        method: "POST",
        body: { email, password },
      });
    const connectSocket = async (token) => {
      const socket = io(socketUrl, {
        auth: { token },
        transports: ["websocket"],
        reconnection: false,
      });
      await new Promise((resolve, reject) => {
        socket.once("connect", resolve);
        socket.once("connect_error", reject);
      });
      return socket;
    };

    const userARegistration = await register("User A", "USERA@example.com");
    assert.equal(userARegistration.response.status, 201);
    assert.equal(userARegistration.payload.data.user.email, "usera@example.com");
    assert.equal(userARegistration.payload.data.user.role, undefined);

    const duplicateRegistration = await register("User A", "usera@example.com");
    assert.equal(duplicateRegistration.response.status, 409);

    const invalidLogin = await login("usera@example.com", "WrongPassword9!");
    assert.equal(invalidLogin.response.status, 401);

    const userALogin = await login("usera@example.com");
    assert.equal(userALogin.response.status, 200);
    assert.equal(userALogin.payload.message, "Login Successful!");
    const tokenA = userALogin.payload.data.token;

    const initialTeamsA = await request("/teams", { token: tokenA });
    assert.deepEqual(initialTeamsA.payload.data, []);
    const invalidTeamId = await request("/teams/not-an-object-id", {
      token: tokenA,
    });
    assert.equal(invalidTeamId.response.status, 400);

    const teamAResponse = await request("/teams", {
      method: "POST",
      token: tokenA,
      body: { name: "Workspace A" },
    });
    assert.equal(teamAResponse.response.status, 201);
    const teamA = teamAResponse.payload.data;
    assert.equal(teamA.owner, userALogin.payload.data.user.id);
    assert.equal(teamA.members[0].role, "OWNER");

    const selfInvite = await request(`/teams/${teamA._id}/members`, {
      method: "POST",
      token: tokenA,
      body: { email: "usera@example.com", role: "MEMBER" },
    });
    assert.equal(selfInvite.response.status, 400);
    const selfRoleChange = await request(
      `/teams/${teamA._id}/members/${userALogin.payload.data.user.id}`,
      {
        method: "PATCH",
        token: tokenA,
        body: { role: "MEMBER" },
      },
    );
    assert.equal(selfRoleChange.response.status, 400);

    const projectAResponse = await request("/projects", {
      method: "POST",
      token: tokenA,
      body: { teamId: teamA._id, name: "Private Project A" },
    });
    assert.equal(projectAResponse.response.status, 201);
    const projectA = projectAResponse.payload.data;

    const taskAResponse = await request(`/tasks/project/${projectA._id}`, {
      method: "POST",
      token: tokenA,
      body: { title: "Private task A" },
    });
    assert.equal(taskAResponse.response.status, 201);
    const taskA = taskAResponse.payload.data;

    const commentAResponse = await request(`/comments/task/${taskA._id}`, {
      method: "POST",
      token: tokenA,
      body: { content: "Private comment A" },
    });
    assert.equal(commentAResponse.response.status, 201);
    const commentA = commentAResponse.payload.data;

    const userBRegistration = await register("User B", "userb@example.com");
    assert.equal(userBRegistration.response.status, 201);
    assert.equal(userBRegistration.payload.data.user.role, undefined);
    const userBLogin = await login("userb@example.com");
    assert.equal(userBLogin.response.status, 200);
    const tokenB = userBLogin.payload.data.token;

    const socketA = await connectSocket(tokenA);
    const socketB = await connectSocket(tokenB);
    const joinRoom = (socket, room) =>
      new Promise((resolve) => socket.emit("room:join", room, resolve));
    try {
      const ownProjectRoom = await joinRoom(socketA, {
        type: "project",
        id: projectA._id,
      });
      assert.deepEqual(ownProjectRoom, { success: true });
      const unauthorizedProjectRoom = await joinRoom(socketB, {
        type: "project",
        id: projectA._id,
      });
      assert.deepEqual(unauthorizedProjectRoom, { success: false });
      const unauthorizedTeamRoom = await joinRoom(socketB, {
        type: "team",
        id: teamA._id,
      });
      assert.deepEqual(unauthorizedTeamRoom, { success: false });
      const malformedRoom = await new Promise((resolve) =>
        socketB.emit("room:join", null, resolve),
      );
      assert.deepEqual(malformedRoom, { success: false });
    } finally {
      socketA.disconnect();
      socketB.disconnect();
    }

    const teamsB = await request("/teams", { token: tokenB });
    assert.deepEqual(teamsB.payload.data, []);
    const projectsB = await request("/projects", { token: tokenB });
    assert.deepEqual(projectsB.payload.data, []);

    for (const [path, options] of [
      [`/teams/${teamA._id}`, {}],
      [`/projects/${projectA._id}`, {}],
      [`/tasks/project/${projectA._id}`, {}],
      [`/tasks/${taskA._id}`, {}],
      [`/comments/task/${taskA._id}`, {}],
      [`/comments/${commentA._id}`, { method: "PATCH", body: { content: "Changed" } }],
      [`/comments/${commentA._id}`, { method: "DELETE" }],
      [`/projects/${projectA._id}`, { method: "PATCH", body: { name: "Changed" } }],
      [`/projects/${projectA._id}`, { method: "DELETE" }],
      [`/tasks/${taskA._id}`, { method: "PATCH", body: { title: "Changed" } }],
      [`/tasks/${taskA._id}`, { method: "DELETE" }],
    ]) {
      const result = await request(path, { ...options, token: tokenB });
      assert.equal(result.response.status, 403, `${options.method || "GET"} ${path}`);
    }

    const unauthorizedProjectCreation = await request("/projects", {
      method: "POST",
      token: tokenB,
      body: { teamId: teamA._id, name: "Unauthorized project" },
    });
    assert.equal(unauthorizedProjectCreation.response.status, 403);

    const teamBResponse = await request("/teams", {
      method: "POST",
      token: tokenB,
      body: { name: "Workspace B" },
    });
    assert.equal(teamBResponse.response.status, 201);
    assert.equal(teamBResponse.payload.data.owner, userBLogin.payload.data.user.id);
    assert.equal(teamBResponse.payload.data.members[0].role, "OWNER");

    const projectBResponse = await request("/projects", {
      method: "POST",
      token: tokenB,
      body: { teamId: teamBResponse.payload.data._id, name: "Private Project B" },
    });
    assert.equal(projectBResponse.response.status, 201);
    const projectB = projectBResponse.payload.data;
    const taskBResponse = await request(`/tasks/project/${projectB._id}`, {
      method: "POST",
      token: tokenB,
      body: { title: "Private task B" },
    });
    assert.equal(taskBResponse.response.status, 201);
    const taskB = taskBResponse.payload.data;
    const commentBResponse = await request(`/comments/task/${taskB._id}`, {
      method: "POST",
      token: tokenB,
      body: { content: "Comment B" },
    });
    assert.equal(commentBResponse.response.status, 201);
    const commentB = commentBResponse.payload.data;
    const projectToDeleteResponse = await request("/projects", {
      method: "POST",
      token: tokenB,
      body: { teamId: teamBResponse.payload.data._id, name: "Disposable project" },
    });
    assert.equal(projectToDeleteResponse.response.status, 201);
    const projectToDelete = projectToDeleteResponse.payload.data;
    const taskInDeletedProjectResponse = await request(
      `/tasks/project/${projectToDelete._id}`,
      {
        method: "POST",
        token: tokenB,
        body: { title: "Task in deleted project" },
      },
    );
    assert.equal(taskInDeletedProjectResponse.response.status, 201);
    const taskInDeletedProject = taskInDeletedProjectResponse.payload.data;
    const commentInDeletedProjectResponse = await request(
      `/comments/task/${taskInDeletedProject._id}`,
      {
        method: "POST",
        token: tokenB,
        body: { content: "Comment in deleted project" },
      },
    );
    assert.equal(commentInDeletedProjectResponse.response.status, 201);
    const commentInDeletedProject = commentInDeletedProjectResponse.payload.data;
    const deleteProjectResponse = await request(
      `/projects/${projectToDelete._id}`,
      { method: "DELETE", token: tokenB },
    );
    assert.equal(deleteProjectResponse.response.status, 204);
    const orphanTaskResult = await request(
      `/tasks/${taskInDeletedProject._id}`,
      { token: tokenB },
    );
    assert.equal(orphanTaskResult.response.status, 404);
    const orphanCommentResult = await request(
      `/comments/${commentInDeletedProject._id}`,
      { method: "DELETE", token: tokenB },
    );
    assert.equal(orphanCommentResult.response.status, 404);
    const remainingProject = await request(`/projects/${projectB._id}`, {
      token: tokenB,
    });
    assert.equal(remainingProject.response.status, 200);

    const projectsAfterB = await request("/projects", { token: tokenB });
    assert.deepEqual(
      projectsAfterB.payload.data.map((project) => project._id),
      [projectB._id],
    );
    const projectsAfterA = await request("/projects", { token: tokenA });
    assert.deepEqual(
      projectsAfterA.payload.data.map((project) => project._id),
      [projectA._id],
    );

    for (const [path, options] of [
      [`/projects/${projectB._id}`, {}],
      [`/tasks/project/${projectB._id}`, {}],
      [`/tasks/${taskB._id}`, {}],
      [`/tasks/${taskB._id}`, { method: "PATCH", body: { title: "Changed" } }],
      [`/tasks/${taskB._id}`, { method: "DELETE" }],
    ]) {
      const result = await request(path, { ...options, token: tokenA });
      assert.equal(result.response.status, 403, `${options.method || "GET"} ${path}`);
    }

    const updateTaskB = await request(`/tasks/${taskB._id}`, {
      method: "PATCH",
      token: tokenB,
      body: { title: "Updated task B" },
    });
    assert.equal(updateTaskB.response.status, 200);
    assert.equal(updateTaskB.payload.data.title, "Updated task B");
    const deleteTaskB = await request(`/tasks/${taskB._id}`, {
      method: "DELETE",
      token: tokenB,
    });
    assert.equal(deleteTaskB.response.status, 204);
    const tasksBAfterDelete = await request(`/tasks/project/${projectB._id}`, {
      token: tokenB,
    });
    assert.deepEqual(tasksBAfterDelete.payload.data, []);
    const tasksAAfterBDelete = await request(`/tasks/project/${projectA._id}`, {
      token: tokenA,
    });
    assert.deepEqual(
      tasksAAfterBDelete.payload.data.map((task) => task._id),
      [taskA._id],
    );
    const commentAAfterBDelete = await request(`/comments/${commentA._id}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(commentAAfterBDelete.response.status, 204);
    const commentBAfterTaskDelete = await request(`/comments/${commentB._id}`, {
      method: "DELETE",
      token: tokenB,
    });
    assert.equal(commentBAfterTaskDelete.response.status, 404);

    const inviteUserB = await request(`/teams/${teamA._id}/members`, {
      method: "POST",
      token: tokenA,
      body: { email: "USERB@example.com", role: "ADMIN" },
    });
    assert.equal(inviteUserB.response.status, 201);
    const adminCannotChangeAdminRole = await request(
      `/teams/${teamA._id}/members/${userBLogin.payload.data.user.id}`,
      {
        method: "PATCH",
        token: tokenB,
        body: { role: "MEMBER" },
      },
    );
    assert.equal(adminCannotChangeAdminRole.response.status, 403);
    const workspaceSettingsUpdate = await request(`/teams/${teamA._id}`, {
      method: "PATCH",
      token: tokenB,
      body: {
        logoUrl: "https://assets.example.test/workspace.png",
        settings: { timezone: "Asia/Colombo", weekStartsOn: 0 },
      },
    });
    assert.equal(workspaceSettingsUpdate.response.status, 200);
    assert.equal(
      workspaceSettingsUpdate.payload.data.settings.timezone,
      "Asia/Colombo",
    );
    const invalidWorkspaceTimeZone = await request(`/teams/${teamA._id}`, {
      method: "PATCH",
      token: tokenA,
      body: { settings: { timezone: "Invalid/Zone" } },
    });
    assert.equal(invalidWorkspaceTimeZone.response.status, 422);
    const invalidWorkspaceLogo = await request(`/teams/${teamA._id}`, {
      method: "PATCH",
      token: tokenA,
      body: { logoUrl: "javascript:alert(1)" },
    });
    assert.equal(invalidWorkspaceLogo.response.status, 422);
    const explicitlySharedProject = await request(`/projects/${projectA._id}`, {
      token: tokenB,
    });
    assert.equal(explicitlySharedProject.response.status, 200);
    const adminProject = await request("/projects", {
      method: "POST",
      token: tokenB,
      body: { teamId: teamA._id, name: "Admin-created project" },
    });
    assert.equal(adminProject.response.status, 201);
    assert.equal(
      adminProject.payload.data.createdBy,
      userBLogin.payload.data.user.id,
    );
    const invitedSocket = await connectSocket(tokenB);
    try {
      const sharedProjectRoom = await joinRoom(invitedSocket, {
        type: "project",
        id: projectA._id,
      });
      assert.deepEqual(sharedProjectRoom, { success: true });
    } finally {
      invitedSocket.disconnect();
    }

    const userCRegistration = await register("User C", "userc@example.com");
    assert.equal(userCRegistration.response.status, 201);
    const invitationResponse = await request(
      `/workspaces/${teamA._id}/invitations`,
      {
        method: "POST",
        token: tokenA,
        body: { email: "USERC@example.com", role: "MEMBER" },
      },
    );
    assert.equal(
      invitationResponse.response.status,
      201,
      JSON.stringify(invitationResponse.payload),
    );
    assert.equal(invitationResponse.payload.data.emailSent, false);
    const invitationToken = new URL(
      invitationResponse.payload.data.invitationUrl,
    ).searchParams.get("invite");
    const invitationPreview = await request(`/invitations/${invitationToken}`);
    assert.equal(invitationPreview.response.status, 200);
    assert.equal(invitationPreview.payload.data.email, "userc@example.com");

    const wrongAccountAcceptance = await request(
      `/invitations/${invitationToken}/accept`,
      { method: "POST", token: tokenB },
    );
    assert.equal(wrongAccountAcceptance.response.status, 403);
    const userCLogin = await login("userc@example.com");
    assert.equal(userCLogin.response.status, 200);
    const tokenC = userCLogin.payload.data.token;
    const acceptedInvitation = await request(
      `/invitations/${invitationToken}/accept`,
      { method: "POST", token: tokenC },
    );
    assert.equal(acceptedInvitation.response.status, 200);
    assert.equal(
      acceptedInvitation.payload.data.workspaceId.toString(),
      teamA._id,
    );
    const repeatedAcceptance = await request(
      `/invitations/${invitationToken}/accept`,
      { method: "POST", token: tokenC },
    );
    assert.equal(repeatedAcceptance.response.status, 200);
    const listedInvitations = await request(
      `/workspaces/${teamA._id}/invitations`,
      { token: tokenA },
    );
    assert.equal(listedInvitations.response.status, 200);
    assert.equal(
      listedInvitations.payload.data.find(
        (invitation) => invitation.email === "userc@example.com",
      ).status,
      "ACCEPTED",
    );
    const invitationToRevoke = await request(
      `/workspaces/${teamA._id}/invitations`,
      {
        method: "POST",
        token: tokenA,
        body: { email: "userd@example.com", role: "MEMBER" },
      },
    );
    assert.equal(invitationToRevoke.response.status, 201);
    const revokeResult = await request(
      `/workspaces/${teamA._id}/invitations/${invitationToRevoke.payload.data.id}`,
      { method: "DELETE", token: tokenA },
    );
    assert.equal(revokeResult.response.status, 204);
    const revokedPreview = await request(
      `/invitations/${new URL(invitationToRevoke.payload.data.invitationUrl).searchParams.get("invite")}`,
    );
    assert.equal(revokedPreview.response.status, 410);
    const invitationToExpire = await request(
      `/workspaces/${teamA._id}/invitations`,
      {
        method: "POST",
        token: tokenA,
        body: { email: "usere@example.com", role: "MEMBER" },
      },
    );
    assert.equal(invitationToExpire.response.status, 201);
    const expiredInvitationToken = new URL(
      invitationToExpire.payload.data.invitationUrl,
    ).searchParams.get("invite");
    await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 3000 });
    await Invitation.updateOne(
      {
        tokenHash: createHash("sha256")
          .update(expiredInvitationToken)
          .digest("hex"),
      },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const expiredPreview = await request(
      `/invitations/${expiredInvitationToken}`,
    );
    assert.equal(expiredPreview.response.status, 410);
    const invitationsAfterExpiry = await request(
      `/workspaces/${teamA._id}/invitations`,
      { token: tokenA },
    );
    assert.equal(
      invitationsAfterExpiry.payload.data.find(
        (invitation) => invitation.email === "usere@example.com",
      ).status,
      "EXPIRED",
    );

    const promoteBToLead = await request(
      `/teams/${teamA._id}/members/${userBLogin.payload.data.user.id}`,
      {
        method: "PATCH",
        token: tokenA,
        body: { role: "TEAM_LEAD" },
      },
    );
    assert.equal(promoteBToLead.response.status, 200);
    const nestedTeamResponse = await request(
      `/workspaces/${teamA._id}/teams`,
      {
        method: "POST",
        token: tokenA,
        body: {
          name: "Team C",
          lead: userBLogin.payload.data.user.id,
          members: [userCLogin.payload.data.user.id],
        },
      },
    );
    assert.equal(nestedTeamResponse.response.status, 201);
    const nestedTeam = nestedTeamResponse.payload.data;
    const memberGroups = await request(
      `/workspaces/${teamA._id}/teams`,
      { token: tokenC },
    );
    assert.deepEqual(
      memberGroups.payload.data.map((group) => group._id),
      [nestedTeam._id],
    );
    const teamLeadGroups = await request(
      `/workspaces/${teamA._id}/teams`,
      { token: tokenB },
    );
    assert.deepEqual(
      teamLeadGroups.payload.data.map((group) => group._id),
      [nestedTeam._id],
    );
    const createdAssignedTask = await request(
      `/tasks/project/${projectA._id}`,
      {
        method: "POST",
        token: tokenA,
        body: {
          title: "Assigned group task",
          team: nestedTeam._id,
          assignee: userCLogin.payload.data.user.id,
        },
      },
    );
    assert.equal(createdAssignedTask.response.status, 201);
    const taskForMember = createdAssignedTask.payload.data;
    const otherTeamResponse = await request(
      `/workspaces/${teamA._id}/teams`,
      {
        method: "POST",
        token: tokenA,
        body: {
          name: "Team Without C",
          lead: userBLogin.payload.data.user.id,
          members: [],
        },
      },
    );
    assert.equal(otherTeamResponse.response.status, 201);
    const invalidTeamChange = await request(
      `/tasks/${taskForMember._id}`,
      {
        method: "PATCH",
        token: tokenA,
        body: { team: otherTeamResponse.payload.data._id },
      },
    );
    assert.equal(invalidTeamChange.response.status, 422);
    const invalidAssigneeChange = await request(
      `/tasks/${taskForMember._id}`,
      {
        method: "PATCH",
        token: tokenA,
        body: { assignee: userALogin.payload.data.user.id },
      },
    );
    assert.equal(invalidAssigneeChange.response.status, 422);
    const memberTaskList = await request(
      `/tasks/project/${projectA._id}`,
      { token: tokenC },
    );
    assert.deepEqual(
      memberTaskList.payload.data.map((task) => task._id),
      [taskForMember._id],
    );
    const memberCannotReadUnassignedTask = await request(
      `/tasks/${taskA._id}`,
      { token: tokenC },
    );
    assert.equal(memberCannotReadUnassignedTask.response.status, 403);
    const leadCannotReadUnassignedTask = await request(
      `/tasks/${taskA._id}`,
      { token: tokenB },
    );
    assert.equal(leadCannotReadUnassignedTask.response.status, 403);
    const memberCannotEditTask = await request(
      `/tasks/${taskForMember._id}`,
      {
        method: "PATCH",
        token: tokenC,
        body: { title: "Unauthorized edit" },
      },
    );
    assert.equal(memberCannotEditTask.response.status, 403);
    const memberCanUpdateProgress = await request(
      `/tasks/${taskForMember._id}`,
      {
        method: "PATCH",
        token: tokenC,
        body: { status: "IN_PROGRESS" },
      },
    );
    assert.equal(memberCanUpdateProgress.response.status, 200);
    const memberCannotSelfApprove = await request(
      `/tasks/${taskForMember._id}/move`,
      {
        method: "PATCH",
        token: tokenC,
        body: { status: "DONE", position: 0 },
      },
    );
    assert.equal(memberCannotSelfApprove.response.status, 403);
    const leadCanReadAssignedTask = await request(
      `/tasks/${taskForMember._id}`,
      { token: tokenB },
    );
    assert.equal(leadCanReadAssignedTask.response.status, 200);
    const leadCannotAssignOutsideTeam = await request(
      `/tasks/project/${projectA._id}`,
      {
        method: "POST",
        token: tokenB,
        body: {
          title: "Unrelated assignment",
          team: nestedTeam._id,
          assignee: userALogin.payload.data.user.id,
        },
      },
    );
    assert.equal(leadCannotAssignOutsideTeam.response.status, 422);
    const demoteLead = await request(
      `/teams/${teamA._id}/members/${userBLogin.payload.data.user.id}`,
      {
        method: "PATCH",
        token: tokenA,
        body: { role: "MEMBER" },
      },
    );
    assert.equal(demoteLead.response.status, 200);
    const formerLeadCannotEditGroup = await request(
      `/workspaces/${teamA._id}/teams/${nestedTeam._id}`,
      {
        method: "PATCH",
        token: tokenB,
        body: { name: "Unauthorized group edit" },
      },
    );
    assert.equal(formerLeadCannotEditGroup.response.status, 403);
    const formerLeadCannotReadTeamTask = await request(
      `/tasks/${taskForMember._id}`,
      { token: tokenB },
    );
    assert.equal(formerLeadCannotReadTeamTask.response.status, 403);
    const removeBFromWorkspace = await request(
      `/teams/${teamA._id}/members/${userBLogin.payload.data.user.id}`,
      { method: "DELETE", token: tokenA },
    );
    assert.equal(removeBFromWorkspace.response.status, 204);
    const removedMemberCannotListWorkspaceTeams = await request(
      `/workspaces/${teamA._id}/teams`,
      { token: tokenB },
    );
    assert.equal(removedMemberCannotListWorkspaceTeams.response.status, 403);
    const removedMemberCannotAccessWorkspaceProject = await request(
      `/projects/${projectA._id}`,
      { token: tokenB },
    );
    assert.equal(removedMemberCannotAccessWorkspaceProject.response.status, 403);

    const weakPasswordChange = await request("/auth/change-password", {
      method: "POST",
      token: tokenA,
      body: {
        currentPassword: "StrongPassword9!",
        newPassword: "weak",
      },
    });
    assert.equal(weakPasswordChange.response.status, 422);

    const passwordChange = await request("/auth/change-password", {
      method: "POST",
      token: tokenA,
      body: {
        currentPassword: "StrongPassword9!",
        newPassword: "AnotherStrongPassword2!",
      },
    });
    assert.equal(passwordChange.response.status, 200);
    const revokedAfterPasswordChange = await request("/teams", {
      token: tokenA,
    });
    assert.equal(revokedAfterPasswordChange.response.status, 401);
    const validNewPassword = await login("usera@example.com", "AnotherStrongPassword2!");
    assert.equal(validNewPassword.response.status, 200);

    const expiredToken = jwt.sign(
      { userId: userBLogin.payload.data.user.id, tokenVersion: 0 },
      jwtSecret,
      { expiresIn: "1ms" },
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    const expiredRequest = await request("/teams", { token: expiredToken });
    assert.equal(expiredRequest.response.status, 401);

    const logout = await request("/auth/logout", {
      method: "POST",
      token: tokenB,
    });
    assert.equal(logout.response.status, 204);
    const revokedRequest = await request("/teams", { token: tokenB });
    assert.equal(revokedRequest.response.status, 401);
  },
);
