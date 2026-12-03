import { randomUUID } from "node:crypto";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const frontend = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(frontend, "..");
const database = `taskforge_e2e_${randomUUID().replace(/-/g, "")}`;
const mongoBase = new URL(
  process.env.E2E_MONGODB_BASE_URI || "mongodb://127.0.0.1:27017",
);
mongoBase.pathname = `/${database}`;
process.env.E2E_MONGODB_URI = mongoBase.toString();

const serverEnv = {
  ...process.env,
  MONGODB_URI: process.env.E2E_MONGODB_URI,
  JWT_SECRET: "TaskForge isolated Playwright test key 2026",
  CLIENT_ORIGIN: "http://127.0.0.1:5173",
  PORT: "5000",
  NODE_ENV: "test",
};

export default defineConfig({
  testDir: "./tests",
  globalSetup: path.join(root, "backend/playwrightSetup.js"),
  globalTeardown: path.join(root, "backend/playwrightTeardown.js"),
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "mobile-chrome",
      testMatch: "**/responsive.spec.js",
      use: { ...devices["Pixel 7"] },
    },
  ],
  webServer: [
    {
      command: "npm start",
      cwd: path.join(root, "backend"),
      url: "http://127.0.0.1:5000/api/health",
      env: serverEnv,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      cwd: frontend,
      url: "http://127.0.0.1:5173",
      env: { ...process.env },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});

