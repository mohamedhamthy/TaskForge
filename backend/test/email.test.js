import assert from "node:assert/strict";
import { test } from "node:test";
import { sendWorkspaceInvitation } from "../src/services/email.js";

test("workspace invitation email reports SMTP as unconfigured", async () => {
  const keys = ["SMTP_HOST", "SMTP_FROM"];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) process.env[key] = "";

  try {
    assert.deepEqual(
      await sendWorkspaceInvitation({
        to: "invitee@example.test",
        workspaceName: "TaskForge",
        url: "https://taskforge.example/invite",
      }),
      { sent: false, reason: "SMTP is not configured" },
    );
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
