import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { after, test } from "node:test";

const backendDirectory = fileURLToPath(new URL("../", import.meta.url));
const databaseName = `taskforge_smtp_optional_${process.pid}_${randomBytes(4).toString("hex")}`;
const databaseUri = `mongodb://127.0.0.1:27017/${databaseName}?serverSelectionTimeoutMS=5000`;
let apiProcess;
let databaseReady = false;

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
  if (!databaseReady) return;
  await mongoose.connect(databaseUri, { serverSelectionTimeoutMS: 3000 });
  try {
    await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

test(
  "production API starts without SMTP and reports invitation email as unsent",
  { timeout: 30000 },
  async () => {
    const port = await unusedPort();
    const baseUrl = `http://127.0.0.1:${port}/api`;
    const output = [];
    apiProcess = spawn(process.execPath, ["src/server.js"], {
      cwd: backendDirectory,
      env: {
        ...process.env,
        MONGODB_URI: databaseUri,
        JWT_SECRET: randomBytes(48).toString("base64url"),
        NODE_ENV: "production",
        PORT: String(port),
        CLIENT_ORIGIN: "https://taskforge.example",
        FRONTEND_URL: "https://taskforge.example",
        SMTP_HOST: "",
        SMTP_PORT: "587",
        SMTP_SECURE: "false",
        SMTP_USER: "",
        SMTP_PASS: "",
        SMTP_FROM: "",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    apiProcess.stdout.on("data", (chunk) => output.push(chunk.toString()));
    apiProcess.stderr.on("data", (chunk) => output.push(chunk.toString()));

    try {
      let ready = false;
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (apiProcess.exitCode !== null) break;
        try {
          const response = await fetch(`${baseUrl}/health`);
          if (response.ok) {
            ready = true;
            databaseReady = true;
            break;
          }
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      assert.ok(ready, `API did not start without SMTP:\n${output.join("")}`);

      const password = "TaskForgeE2E!Password24";
      const registrationResponse = await fetch(`${baseUrl}/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "SMTP Optional Owner",
          email: `smtp-optional-${process.pid}@example.test`,
          password,
          confirmPassword: password,
        }),
      });
      const registration = await registrationResponse.json();
      assert.equal(
        registrationResponse.status,
        201,
        JSON.stringify(registration),
      );

      const workspaceResponse = await fetch(`${baseUrl}/teams`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${registration.data.token}`,
        },
        body: JSON.stringify({ name: "SMTP Optional Workspace" }),
      });
      const workspace = await workspaceResponse.json();
      assert.equal(workspaceResponse.status, 201, JSON.stringify(workspace));

      const invitationResponse = await fetch(
        `${baseUrl}/workspaces/${workspace.data._id}/invitations`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${registration.data.token}`,
          },
          body: JSON.stringify({
            email: "smtp-invitee@example.test",
            role: "MEMBER",
          }),
        },
      );
      const invitation = await invitationResponse.json();
      assert.equal(invitationResponse.status, 201, JSON.stringify(invitation));
      assert.equal(invitation.data.emailSent, false);
      assert.equal(invitation.data.emailError, "SMTP is not configured");
      assert.match(invitation.message, /email was not sent/i);
      assert.ok(invitation.data.invitationUrl);
    } finally {
      await stopServer();
    }
  },
);
