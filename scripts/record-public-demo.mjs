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
    target: "#hero-title",
    expectedSceneId: "AGENT_OBSERVED",
    durationMs: 5_000,
  }),
  Object.freeze({
    name: "Advance to agent inferred",
    action: "next",
    target: "#next-control",
    expectedSceneId: "AGENT_INFERRED",
    durationMs: 10_000,
  }),
  Object.freeze({
    name: "Advance to source corrected",
    action: "next",
    target: "#next-control",
    expectedSceneId: "SOURCE_CORRECTED",
    durationMs: 10_000,
  }),
  Object.freeze({
    name: "Advance to MatchFlight retracted",
    action: "next",
    target: "#next-control",
    expectedSceneId: "MATCHFLIGHT_RETRACTED",
    durationMs: 12_000,
  }),
  Object.freeze({
    name: "Open Receipt Inspector",
    action: "open-receipt",
    target: "#receipt-details",
    expectedSceneId: "MATCHFLIGHT_RETRACTED",
    durationMs: 8_000,
  }),
  Object.freeze({
    name: "Show Authority Strip and Second Invariant",
    action: "show-boundaries",
    target: ".authority-strip",
    secondaryTarget: ".second-invariant",
    expectedSceneId: "MATCHFLIGHT_RETRACTED",
    durationMs: 7_000,
  }),
]);
export const STORYBOARD_DURATION_MS = STORYBOARD.reduce(
  (total, beat) => total + beat.durationMs,
  0,
);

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
  await page.locator("#story-title").waitFor({ state: "visible" });
  await page.locator("#flight-recorder").scrollIntoViewIfNeeded();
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
  } else if (beat.action === "next") {
    await page.locator(beat.target).click();
    await waitForScene(page, beat.expectedSceneId);
    if (beat.expectedSceneId === "SOURCE_CORRECTED") {
      await page.locator('[data-presentation-state="correction-focus"]').waitFor({ state: "visible" });
    }
    if (beat.expectedSceneId === "MATCHFLIGHT_RETRACTED") {
      await page
        .locator('#graph-layer [data-evidence-status="retracted"]')
        .first()
        .waitFor({ state: "visible" });
    }
  } else if (beat.action === "open-receipt") {
    const details = page.locator(beat.target);
    await details.waitFor({ state: "visible" });
    if (!(await details.evaluate((element) => element.open))) {
      await details.locator("summary").click();
    }
    await page.locator("#raw-frame").waitFor({ state: "visible" });
    await page.locator("#sequence-checksum").waitFor({ state: "visible" });
    await details.scrollIntoViewIfNeeded();
  } else if (beat.action === "show-boundaries") {
    const authority = page.locator(beat.target);
    const secondInvariant = page.locator(beat.secondaryTarget);
    await authority.waitFor({ state: "visible" });
    await secondInvariant.waitFor({ state: "visible" });
    await authority.evaluate((element) => {
      const top = element.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ behavior: "instant", top: Math.max(0, top - 48) });
    });
  } else {
    throw new Error(`Unsupported storyboard action: ${beat.action}`);
  }

  await page
    .locator(`#flight-recorder[data-scene-id="${beat.expectedSceneId}"]`)
    .waitFor({ state: "visible" });
}

function elapsedMilliseconds(start, end = performance.now()) {
  return Number((end - start).toFixed(3));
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

    const page = await context.newPage();
    const video = page.video();
    if (video === null) throw new Error("Playwright video capture did not start");
    const videoStartedAt = performance.now();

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
    const storyboardStartedAt = performance.now();
    const leadInMs = elapsedMilliseconds(videoStartedAt, storyboardStartedAt);
    let cumulativeDurationMs = 0;
    const beatTimings = [];

    for (const beat of STORYBOARD) {
      const beatStartedAt = performance.now();
      await performBeat(page, beat);
      const actionCompletedAt = performance.now();
      cumulativeDurationMs += beat.durationMs;
      const beatDeadline = storyboardStartedAt + cumulativeDurationMs;
      const remainingMs = beatDeadline - performance.now();
      if (remainingMs < 0) {
        throw new Error(
          `Storyboard action overran the ${beat.name} deadline by ${Math.abs(remainingMs).toFixed(3)} ms`,
        );
      }
      await page.waitForTimeout(remainingMs);
      const beatEndedAt = performance.now();
      beatTimings.push({
        name: beat.name,
        target: beat.target,
        expectedSceneId: beat.expectedSceneId,
        scheduledStartMs: cumulativeDurationMs - beat.durationMs,
        scheduledEndMs: cumulativeDurationMs,
        actualStartMs: elapsedMilliseconds(storyboardStartedAt, beatStartedAt),
        actionCompletedMs: elapsedMilliseconds(
          storyboardStartedAt,
          actionCompletedAt,
        ),
        actualEndMs: elapsedMilliseconds(storyboardStartedAt, beatEndedAt),
        actionDurationMs: elapsedMilliseconds(beatStartedAt, actionCompletedAt),
        waitDurationMs: elapsedMilliseconds(actionCompletedAt, beatEndedAt),
        actualDurationMs: elapsedMilliseconds(beatStartedAt, beatEndedAt),
        deadlineOverrunMs: Math.max(
          0,
          elapsedMilliseconds(beatDeadline, beatEndedAt),
        ),
      });
    }
    const storyboardEndedAt = performance.now();
    const actualStoryDurationMs = elapsedMilliseconds(
      storyboardStartedAt,
      storyboardEndedAt,
    );
    const timelineOverrunMs = Math.max(
      0,
      Number((actualStoryDurationMs - STORYBOARD_DURATION_MS).toFixed(3)),
    );

    await context.close();
    context = undefined;
    const temporaryVideoPath = await video.path();
    await browser.close();
    browser = undefined;

    await mkdir(dirname(outputPath), { recursive: true });
    await moveFile(temporaryVideoPath, outputPath);
    await writeFile(
      timingPath,
      `${JSON.stringify(
        {
          schemaVersion: "matchflight-recording-timing/v1",
          sourceUrl: finalUrl.href,
          viewport: VIEWPORT,
          leadInMs,
          storyDurationMs: STORYBOARD_DURATION_MS,
          actualStoryDurationMs,
          timelineOverrunMs,
          beatTimings,
          storyboard: STORYBOARD,
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    return {
      actualStoryDurationMs,
      leadInMs,
      outputPath,
      storyDurationMs: STORYBOARD_DURATION_MS,
      timelineOverrunMs,
      timingPath,
    };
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
    .then(({
      actualStoryDurationMs,
      leadInMs,
      outputPath,
      storyDurationMs,
      timelineOverrunMs,
      timingPath,
    }) => {
      console.log(`Recorded ${storyDurationMs} ms storyboard to ${outputPath}`);
      console.log(
        `Timing sidecar ${timingPath} (leadInMs ${leadInMs}, actualStoryDurationMs ${actualStoryDurationMs}, timelineOverrunMs ${timelineOverrunMs})`,
      );
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
