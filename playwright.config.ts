import { defineConfig, devices } from "@playwright/test";

const localBaseUrl = "http://127.0.0.1:4175/matchflight/";
const remoteBaseUrl = process.env.MATCHFLIGHT_BASE_URL;

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "matchflight.spec.ts",
  outputDir: "./artifacts/playwright-results",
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
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: remoteBaseUrl
    ? undefined
    : {
        command: "node scripts/serve-public.mjs",
        url: localBaseUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 15_000,
      },
});
