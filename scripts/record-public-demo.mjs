import { chromium } from "@playwright/test";
import { copyFile, mkdir, mkdtemp, rename, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";

export const DEFAULT_PUBLIC_URL =
  "https://terminallylazy.github.io/matchflight/";
export const VIEWPORT = Object.freeze({ width: 1280, height: 720 });
export const RECORDING_OUTPUT =
  "artifacts/outreach/matchflight-agent-native-demo.webm";
export const TIMING_OUTPUT =
  "artifacts/outreach/matchflight-agent-native-demo.timing.json";

export const STORYBOARD = Object.freeze([
  Object.freeze({
    name: "Hold hero and verified recorder",
    action: "hold",
    target: ".hero",
    durationMs: 5_000,
  }),
  Object.freeze({
    name: "Advance to agent inferred",
    action: "next",
    target: '[data-scene-id="AGENT_INFERRED"]',
    sceneId: "AGENT_INFERRED",
    durationMs: 10_000,
  }),
  Object.freeze({
    name: "Advance to source corrected",
    action: "next",
    target: '[data-scene-id="SOURCE_CORRECTED"]',
    sceneId: "SOURCE_CORRECTED",
    durationMs: 10_000,
  }),
  Object.freeze({
    name: "Advance to MatchFlight retracted",
    action: "next",
    target: '[data-scene-id="MATCHFLIGHT_RETRACTED"]',
    sceneId: "MATCHFLIGHT_RETRACTED",
    durationMs: 12_000,
  }),
  Object.freeze({
    name: "Open Receipt Inspector",
    action: "open-receipt",
    target: "#receipt-details",
    durationMs: 8_000,
  }),
  Object.freeze({
    name: "Show Authority Strip and Second Invariant",
    action: "show-boundaries",
    target: ".authority-strip",
    secondaryTarget: ".second-invariant",
    durationMs: 7_000,
  }),
]);

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "[::1]", "localhost"]);

export function validateRecordingUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Recording URL must be an absolute HTTPS URL");
  }
  if (url.username || url.password) {
    throw new Error("Recording URL must not contain credentials");
  }
  const loopbackHttp =
    url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
  if (url.protocol !== "https:" && !loopbackHttp) {
    throw new Error("Remote recording URL must use HTTPS");
  }
  return url;
}

async function moveFile(source, destination) {
  await rm(destination, { force: true });
  try {
    await rename(source, destination);
  } catch (error) {
    if (error?.code !== "EXDEV") throw error;
    await copyFile(source, destination);
    await unlink(source);
  }
}

async function waitForScene(page, sceneId) {
  await page
    .locator(`#flight-recorder[data-scene-id="${sceneId}"]`)
    .waitFor({ state: "visible" });
  await page
    .locator(`[data-scene-id="${sceneId}"][aria-current="step"]`)
    .waitFor({ state: "visible" });
  const caption = page.locator("#story-caption");
  await caption.waitFor({ state: "visible" });
  await caption.scrollIntoViewIfNeeded();
}

async function pauseAutoplay(page) {
  const pause = page.locator("#pause-control");
  await pause.waitFor({ state: "visible" });
  if ((await pause.getAttribute("aria-pressed")) !== "true") {
    await pause.click();
  }
  await page.waitForFunction(
    () => document.querySelector("#pause-control")?.getAttribute("aria-pressed") === "true",
  );
}

async function performBeat(page, beat) {
  if (beat.action === "hold") {
    await page.locator(beat.target).waitFor({ state: "visible" });
    await page.locator(beat.target).scrollIntoViewIfNeeded();
    return;
  }

  if (beat.action === "next") {
    await page.locator("#next-control").click();
    await waitForScene(page, beat.sceneId);
    if (beat.sceneId === "SOURCE_CORRECTED") {
      await page.locator("#reason-codes").waitFor({ state: "visible" });
    }
    if (beat.sceneId === "MATCHFLIGHT_RETRACTED") {
      await page
        .locator('#evidence-rail [data-evidence-state="retracted"]')
        .first()
        .waitFor({ state: "visible" });
    }
    return;
  }

  if (beat.action === "open-receipt") {
    const details = page.locator(beat.target);
    await details.waitFor({ state: "visible" });
    if (!(await details.evaluate((element) => element.open))) {
      await details.locator("summary").click();
    }
    await page.locator("#raw-frame").waitFor({ state: "visible" });
    await page.locator("#sequence-checksum").waitFor({ state: "visible" });
    await details.scrollIntoViewIfNeeded();
    return;
  }

  if (beat.action === "show-boundaries") {
    const authority = page.locator(beat.target);
    const secondInvariant = page.locator(beat.secondaryTarget);
    await authority.waitFor({ state: "visible" });
    await secondInvariant.waitFor({ state: "visible" });
    await authority.evaluate((element) => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ behavior: "instant", top: Math.max(0, top - 48) });
    });
    return;
  }

  throw new Error(`Unsupported storyboard action: ${beat.action}`);
}

export async function recordPublicDemo(source = DEFAULT_PUBLIC_URL) {
  const requestedUrl = validateRecordingUrl(source);
  const outputPath = resolve(repositoryRoot, RECORDING_OUTPUT);
  const timingPath = resolve(repositoryRoot, TIMING_OUTPUT);
  const temporaryRoot = await mkdtemp(join(tmpdir(), "matchflight-public-demo-"));
  let browser;
  let context;

  try {
    browser = await chromium.launch({ headless: true });
    context = await browser.newContext({
      viewport: VIEWPORT,
      recordVideo: { dir: temporaryRoot, size: VIEWPORT },
    });

    const videoStartedAt = performance.now();
    const page = await context.newPage();
    const video = page.video();
    if (video === null) throw new Error("Playwright video capture did not start");

    const response = await page.goto(requestedUrl.href, {
      waitUntil: "domcontentloaded",
    });
    if (response === null || !response.ok()) {
      throw new Error(`Public demo navigation failed: HTTP ${response?.status() ?? "unknown"}`);
    }

    const finalUrl = validateRecordingUrl(page.url());
    if (finalUrl.origin !== requestedUrl.origin) {
      throw new Error("Public demo navigation crossed the requested origin");
    }

    await page
      .locator('#flight-recorder[data-contract-state="verified"]')
      .waitFor({ state: "visible", timeout: 30_000 });
    await pauseAutoplay(page);
    await waitForScene(page, "AGENT_OBSERVED");
    const leadInMs = Math.round(performance.now() - videoStartedAt);

    for (const beat of STORYBOARD) {
      await performBeat(page, beat);
      await page.waitForTimeout(beat.durationMs);
    }

    await context.close();
    context = undefined;
    const temporaryVideoPath = await video.path();
    await browser.close();
    browser = undefined;

    await mkdir(dirname(outputPath), { recursive: true });
    await moveFile(temporaryVideoPath, outputPath);
    const storyDurationMs = STORYBOARD.reduce(
      (total, beat) => total + beat.durationMs,
      0,
    );
    await writeFile(
      timingPath,
      `${JSON.stringify(
        {
          schemaVersion: "matchflight-recording-timing/v1",
          sourceUrl: finalUrl.href,
          viewport: VIEWPORT,
          leadInMs,
          storyDurationMs,
          storyboard: STORYBOARD,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    return { leadInMs, outputPath, storyDurationMs, timingPath };
  } finally {
    if (context !== undefined) await context.close().catch(() => {});
    if (browser !== undefined) await browser.close().catch(() => {});
    await rm(temporaryRoot, { force: true, recursive: true });
  }
}

const isDirectInvocation =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectInvocation) {
  const source = process.argv[2] ?? DEFAULT_PUBLIC_URL;
  recordPublicDemo(source)
    .then(({ leadInMs, outputPath, storyDurationMs, timingPath }) => {
      console.log(`Recorded ${storyDurationMs} ms storyboard to ${outputPath}`);
      console.log(`Timing sidecar ${timingPath} (leadInMs ${leadInMs})`);
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
