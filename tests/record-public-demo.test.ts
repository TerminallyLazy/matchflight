import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_PUBLIC_URL,
  RECORDING_OUTPUT,
  STORYBOARD,
  TIMING_OUTPUT,
  VIEWPORT,
  validateRecordingUrl,
} from "../scripts/record-public-demo.mjs";

const scriptPath = fileURLToPath(
  new URL("../scripts/record-public-demo.mjs", import.meta.url),
);

describe("public demo recording contract", () => {
  it("pins the exact six-beat 52-second storyboard to named DOM targets", () => {
    expect(STORYBOARD.map((beat) => beat.durationMs)).toEqual([
      5_000,
      10_000,
      10_000,
      12_000,
      8_000,
      7_000,
    ]);
    expect(STORYBOARD.reduce((total, beat) => total + beat.durationMs, 0)).toBe(
      52_000,
    );
    expect(STORYBOARD).toHaveLength(6);
    expect(STORYBOARD.map((beat) => beat.target)).toEqual([
      "#hero-title",
      "#next-control",
      "#next-control",
      "#next-control",
      "#receipt-details",
      ".authority-strip",
    ]);
    expect(STORYBOARD.map((beat) => beat.expectedSceneId)).toEqual([
      "AGENT_OBSERVED",
      "AGENT_INFERRED",
      "SOURCE_CORRECTED",
      "MATCHFLIGHT_RETRACTED",
      "MATCHFLIGHT_RETRACTED",
      "MATCHFLIGHT_RETRACTED",
    ]);

    for (const beat of STORYBOARD) {
      expect(beat.name).toMatch(/\S/);
      expect(beat.target).toMatch(/^[.#[]/);
      expect(beat.action).toMatch(/\S/);
      expect(beat.expectedSceneId).toMatch(/^[A-Z_]+$/);
    }
  });

  it("defaults to the exact HTTPS Pages deployment and rejects remote plaintext", () => {
    expect(DEFAULT_PUBLIC_URL).toBe(
      "https://terminallylazy.github.io/matchflight/",
    );
    expect(validateRecordingUrl(DEFAULT_PUBLIC_URL).href).toBe(DEFAULT_PUBLIC_URL);
    expect(validateRecordingUrl("http://127.0.0.1:4174/").href).toBe(
      "http://127.0.0.1:4174/",
    );
    expect(() => validateRecordingUrl("http://example.com/matchflight/")).toThrow(
      /HTTPS/i,
    );
    expect(() => validateRecordingUrl("ftp://example.com/matchflight/")).toThrow(
      /HTTPS/i,
    );
  });

  it("pins video geometry, output paths, and a privacy-minimal browser driver", () => {
    expect(VIEWPORT).toEqual({ width: 1280, height: 720 });
    expect(RECORDING_OUTPUT).toBe(
      "artifacts/outreach/matchflight-agent-native-demo.webm",
    );
    expect(TIMING_OUTPUT).toBe(
      "artifacts/outreach/matchflight-agent-native-demo.timing.json",
    );

    const source = readFileSync(scriptPath, "utf8");
    expect(source).toContain("leadInMs");
    expect(source).not.toMatch(/storageState|addCookies|tracing\.|wallet/i);
  });

  it("starts clocks at observable capture boundaries and schedules absolute deadlines", () => {
    const source = readFileSync(scriptPath, "utf8");
    const pageCreated = source.indexOf("const page = await context.newPage()");
    const videoReady = source.indexOf("const video = page.video()");
    const videoClock = source.indexOf("const videoStartedAt = performance.now()");
    const observedReady = source.indexOf(
      'await waitForScene(page, "AGENT_OBSERVED")',
    );
    const storyboardClock = source.indexOf(
      "const storyboardStartedAt = performance.now()",
    );

    expect(pageCreated).toBeGreaterThan(-1);
    expect(videoReady).toBeGreaterThan(pageCreated);
    expect(videoClock).toBeGreaterThan(videoReady);
    expect(storyboardClock).toBeGreaterThan(observedReady);
    expect(source).toContain(
      "const beatDeadline = storyboardStartedAt + cumulativeDurationMs",
    );
    expect(source).toContain(
      "const remainingMs = beatDeadline - performance.now()",
    );
    expect(source).toMatch(/if \(remainingMs < 0\)[\s\S]*overran/i);
    expect(source).not.toContain("page.waitForTimeout(beat.durationMs)");
    expect(source).toContain("actualStoryDurationMs");
    expect(source).toContain("timelineOverrunMs");
    expect(source).toContain("beatTimings");
    for (const field of [
      "scheduledStartMs",
      "scheduledEndMs",
      "actualStartMs",
      "actionCompletedMs",
      "actualEndMs",
      "actionDurationMs",
      "waitDurationMs",
      "actualDurationMs",
      "deadlineOverrunMs",
    ]) {
      expect(source).toContain(field);
    }

    const performBeatSource = source.slice(
      source.indexOf("async function performBeat"),
      source.indexOf("function elapsedMilliseconds"),
    );
    expect(performBeatSource).toContain("page.locator(beat.target).click()");
    expect(performBeatSource).not.toContain(
      'page.locator("#next-control").click()',
    );
  });
});
