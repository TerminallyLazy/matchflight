import { defineConfig, devices } from "@playwright/test";

const localBaseUrl = "http://127.0.0.1:4176/evidenceops/";
const remoteBaseUrl = process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL?.trim() || undefined;

export function normalizeEvidenceOpsBaseUrl(value: string) {
  const url = new URL(value);
  const pathWithoutTrailingSlash = url.pathname.replace(/\/+$/, "");
  url.pathname = pathWithoutTrailingSlash.endsWith("/evidenceops")
    ? `${pathWithoutTrailingSlash}/`
    : `${pathWithoutTrailingSlash}/evidenceops/`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

const configuredBaseUrl = normalizeEvidenceOpsBaseUrl(
  remoteBaseUrl ?? localBaseUrl,
);

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "evidenceops.spec.ts",
  outputDir: "./artifacts/playwright-evidenceops",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: configuredBaseUrl,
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
