import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  timeout: 300000,
  expect: { timeout: 15000 },
  outputDir: "output/playwright/test-results",
  reporter: [
    ["list"],
    ["html", { outputFolder: "output/playwright/report", open: "never" }],
  ],
  use: {
    baseURL: "http://localhost:8081",
    viewport: { width: 390, height: 844 },
    timezoneId: "Asia/Kolkata",
    navigationTimeout: 240000,
    channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run web -- --port 8081 --max-workers 0 --clear",
    url: "http://localhost:8081",
    reuseExistingServer: true,
    timeout: 180000,
    env: { CI: "1", EXPO_NO_TELEMETRY: "1" },
  },
});
