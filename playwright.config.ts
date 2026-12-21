import { defineConfig, devices } from "@playwright/test";

// E2E always runs against the mock LLM (LLM_MODE=mock); real calls happen only in evals.
const PORT = 3100;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://localhost:${PORT}/interview-coach/`, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/interview-coach`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
    env: { LLM_MODE: "mock" },
  },
});
