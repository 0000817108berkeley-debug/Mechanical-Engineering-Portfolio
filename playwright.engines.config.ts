import { defineConfig } from "@playwright/test";
import { browserTestURL } from "./tests/browser-server";

export default defineConfig({
  testDir: "./tests",
  globalSetup: "./tests/browser-server.ts",
  outputDir: "./test-results/engines",
  testMatch: /engines\.spec\.ts/,
  workers: 1,
  timeout: 40_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: browserTestURL(),
    headless: true,
    reducedMotion: "reduce",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "Firefox", use: { browserName: "firefox" } },
    { name: "WebKit", use: { browserName: "webkit" } },
  ],
});
