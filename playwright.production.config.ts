import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results/production",
  testMatch: /production\.spec\.ts/,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4174/Mechanical-Engineering-Portfolio/",
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node scripts/serve-build.mjs",
    url: "http://127.0.0.1:4174/Mechanical-Engineering-Portfolio/",
    reuseExistingServer: false,
  },
});
