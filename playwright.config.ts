import { defineConfig } from "@playwright/test";
import { browserTestURL } from "./tests/browser-server";

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/browser-server.ts",
  outputDir: "./test-results/chrome",
  testIgnore: /(?:production|engines)\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: browserTestURL(),
    channel: "chrome",
    headless: true,
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
