import { defineConfig, devices } from "@playwright/test";

const localBaseUrl = "http://127.0.0.1:4176/evidenceops/";
const remoteBaseUrl = process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL;

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "evidenceops.spec.ts",
  outputDir: "./artifacts/playwright-evidenceops",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: remoteBaseUrl ?? localBaseUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 5"] } },
  ],
  webServer: remoteBaseUrl
    ? undefined
    : {
        command: "npm run dev:evidenceops",
        url: localBaseUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 20_000,
      },
});
