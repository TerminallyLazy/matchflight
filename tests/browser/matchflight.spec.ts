import { expect, test, type Page } from "@playwright/test";
import { request as httpRequest } from "node:http";

const SCENES = [
  "The feed reports a goal at 64′.",
  "3 agents act on the report.",
  "The feed corrects the report.",
  "MatchFlight retracts all 3 outputs.",
] as const;

const RETRACTED_EXTERNAL_IDS = [
  "agent-a.goal-alert",
  "agent-b.market-note",
  "agent-c.rollup",
] as const;

const LOCAL_BASE_URL = "http://127.0.0.1:4175/matchflight/";
const configuredBaseUrl = process.env.MATCHFLIGHT_BASE_URL ?? LOCAL_BASE_URL;
const expectedOrigin = new URL(configuredBaseUrl).origin;
const remoteMode = process.env.MATCHFLIGHT_BASE_URL !== undefined;

async function openVerifiedRecorder(page: Page) {
  await page.goto("./");
  await expect(page.locator("#flight-recorder")).toHaveAttribute(
    "data-contract-state",
    "verified",
  );
  await expect(page.locator("#story-title")).toHaveText(SCENES[0]);
}

async function pause(page: Page) {
  const control = page.locator("#pause-control");
  if ((await control.getAttribute("aria-pressed")) !== "true") {
    await control.click();
  }
  await expect(control).toHaveAttribute("aria-pressed", "true");
}

async function rawStatus(path: string) {
  return await new Promise<number>((resolve, reject) => {
    const request = httpRequest(
      {
        host: "127.0.0.1",
        port: 4175,
        method: "GET",
        path,
      },
      (response) => {
        response.resume();
        response.once("end", () => resolve(response.statusCode ?? 0));
      },
    );
    request.once("error", reject);
    request.end();
  });
}

test("uses the requested local or remote base URL", async ({}, testInfo) => {
  expect(testInfo.project.use.baseURL).toBe(configuredBaseUrl);
});

test("serves public GET and HEAD assets below the configured mount", async ({ request }) => {
  const types = new Map([
    ["./", "text/html"],
    ["./app.js", "text/javascript"],
    ["./styles.css", "text/css"],
    ["./assets/landing/matchflight.svg", "image/svg+xml"],
    ["./assets/landing/relays.webp", "image/webp"],
    ["./assets/landing/hero.webp", "image/webp"],
    ["./assets/landing/hero.webm", "video/webm"],
    ["./demo-sequence.json", "application/json"],
    ["./health", "application/json"],
    ["./fixtures/correction-goal.ndjson", "application/x-ndjson"],
    ["./llms.txt", "text/plain"],
    ["./fonts/B612-Regular.woff2", "font/woff2"],
    ["./demo-sequence.json.sha256", "text/plain"],
  ]);

  for (const [path, type] of types) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    if (remoteMode) {
      expect((await response.body()).length, path).toBeGreaterThan(0);
    } else {
      expect(response.headers()["content-type"], path).toContain(type);
      expect(response.headers()["cache-control"], path).toContain("no-store");
    }
  }

  const head = await request.head("./demo-sequence.json");
  expect(head.status()).toBe(200);
  expect(await head.body()).toHaveLength(0);

  if (!remoteMode) {
    const post = await request.post("./", { data: "forbidden" });
    expect(post.status()).toBe(405);
    expect(post.headers().allow).toBe("GET, HEAD");

    expect(await rawStatus("/matchflight/%2e%2e/package.json")).toBe(400);
    expect(await rawStatus("/matchflight/%2e%2e%2fpackage.json")).toBe(400);
    expect(await rawStatus("/package.json")).toBe(404);
  }
});

test("opens with the first replay headline above the fold and technical text collapsed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openVerifiedRecorder(page);

  const visibleAboveFold = [
    page.getByRole("heading", { level: 1, name: "Portable state is not valid state." }),
    page.locator("#watch-replay"),
    page.locator("#story-title"),
  ];
  for (const locator of visibleAboveFold) {
    await expect(locator).toBeVisible();
    expect(
      await locator.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= window.innerHeight;
      }),
    ).toBe(true);
  }
  await expect(page.locator(".eyebrow, .runtime, #runtime-mode, #story-label")).toHaveCount(0);
  await expect(page.getByText(/Verified synthetic replay/i)).toHaveCount(0);
  await expect(page.locator(".receipt-inspector details[open]")).toHaveCount(0);
  await pause(page);
  await page.getByText("Run locally", { exact: true }).click();
  await expect(page.locator(".shell-command pre > code")).toBeVisible();
  await expect(page.locator("#copy-command")).toBeVisible();
});

test("code blocks preserve exact shell and frame text when copied on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await openVerifiedRecorder(page);
  await pause(page);
  await page.getByText("Run locally", { exact: true }).click();
  await page.locator("#receipt-details summary").click();
  const command = "npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json";
  const replay = page.locator("pre > code#replay-command");
  await expect(replay.locator(".syntax-option")).toHaveCount(2);
  expect(await replay.textContent()).toBe(command);
  await page.locator("#copy-command").click();
  await expect(page.locator("#copy-label")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(command);

  await page.locator("#next-control").click();
  const json = page.locator("pre > code#raw-frame");
  await expect(json.locator(".syntax-key").first()).toBeVisible();
  await page.locator('[aria-controls="raw-frame"]').click();
  await expect(page.locator('[aria-controls="raw-frame"]')).toHaveText("Copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe(await json.textContent());
  expect(JSON.parse(copied).sceneId).toBe("AGENT_INFERRED");
  for (const panel of await page.locator(".receipt-inspector pre").all()) {
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
});

test("manual playback follows sceneId order and exposes three retracted external outputs", async ({
  page,
}) => {
  await openVerifiedRecorder(page);
  await pause(page);

  const observed: string[] = [(await page.locator("#story-title").textContent()) ?? ""];
  for (let index = 1; index < SCENES.length; index += 1) {
    await page.locator("#next-control").click();
    await expect(page.locator("#story-title")).toHaveText(SCENES[index]);
    observed.push((await page.locator("#story-title").textContent()) ?? "");
  }
  expect(observed).toEqual([...SCENES]);

  await page.locator("#trace-details summary").click();
  await expect(page.locator("#reason-codes")).toHaveText("AMEND_TARGET_FOUND");
  const retracted = page.locator(
    '#evidence-rail [data-evidence-state="retracted"]',
  );
  await expect(retracted).toHaveCount(3);
  const visibleIds = await retracted.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-evidence-id")),
  );
  expect(visibleIds).toEqual([...RETRACTED_EXTERNAL_IDS]);
});

test("keeps the complete resolution path and marks the current step in Dependencies", async ({
  page,
}) => {
  await openVerifiedRecorder(page);
  await pause(page);

  await page.locator("#trace-details summary").click();
  const resolutionPath = page.locator("#resolution-path");
  const current = resolutionPath.locator('[aria-current="step"]');
  await expect(resolutionPath).toBeVisible();
  await expect(page.locator("#resolution-path-from")).toHaveText("PROVISIONAL_YES");
  await expect(page.locator("#resolution-path-to")).toHaveText(
    "WITHDRAWN_AFTER_CORRECTION",
  );
  await expect(current).toHaveText("PROVISIONAL_YES");
  await page.locator("#next-control").click();
  await expect(current).toHaveText("PROVISIONAL_YES");
  await page.locator("#next-control").click();
  await expect(current).toHaveText(
    "WITHDRAWN_AFTER_CORRECTION",
  );

  await page.locator("#receipt-details summary").click();
  const correctedFrame = JSON.parse(
    (await page.locator("#raw-frame").textContent()) ?? "",
  );
  const correctedChecksum = await page.locator("#sequence-checksum").innerText();
  await page.locator("#next-control").click();
  const retractedFrame = JSON.parse(
    (await page.locator("#raw-frame").textContent()) ?? "",
  );
  const retractedChecksum = await page.locator("#sequence-checksum").innerText();

  expect(correctedFrame.sceneId).toBe("SOURCE_CORRECTED");
  expect(retractedFrame.sceneId).toBe("MATCHFLIGHT_RETRACTED");
  expect(correctedFrame.report.reportFingerprint).toBe(
    retractedFrame.report.reportFingerprint,
  );
  expect(correctedChecksum).toBe(retractedChecksum);
});

test("stages the scene-four retraction wave in direct-to-transitive order", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await openVerifiedRecorder(page);
  await pause(page);
  await page.locator("#next-control").click();
  await page.locator("#next-control").click();

  await expect(page.locator("#flight-recorder")).toHaveAttribute(
    "data-presentation-state",
    "correction-focus",
  );
  const correctedBranches = page.locator(
    "#dependency-graph .graph-node[data-evidence-status='retracted']",
  );
  await expect(correctedBranches).toHaveCount(3);
  await expect(correctedBranches.locator(".graph-node__label")).toHaveText([
    "Goal alert", "Market note", "Summary",
  ]);
  await page.locator("#next-control").click();
  await expect(page.locator("#flight-recorder")).toHaveAttribute(
    "data-presentation-state", "retraction-wave",
  );
  const waveTargets = page.locator("#dependency-graph [data-retraction-kind]");
  await expect(waveTargets).toHaveCount(3);
  const wave = await waveTargets.evaluateAll((nodes) => nodes.map((node) => ({
    id: node.getAttribute("data-node-id"),
    status: node.getAttribute("data-evidence-status"),
    kind: node.getAttribute("data-retraction-kind"),
    order: Number(node.getAttribute("data-retraction-order")),
  })));
  expect(wave).toEqual(RETRACTED_EXTERNAL_IDS.map((id, order) => ({
    id, order, status: "retracted", kind: order === 2 ? "transitive" : "direct",
  })));
  await expect(page.locator("#graph-layer .graph-edge")).toHaveCount(4);
  await page.locator("#trace-details summary").click();
  const { lineage } = JSON.parse(await page.locator("#raw-frame").textContent() ?? "");
  await expect(page.locator("#dependency-list li")).toHaveCount(
    lineage.sourceEdges.length + lineage.parentEdges.length,
  );
});

test("the painted wave reaches both branches before the summary and stops on the last scene", async ({ page }) => {
  const start = new Date("2026-07-11T10:00:00Z");
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 1000));
  await openVerifiedRecorder(page);
  await page.locator("#flight-recorder").evaluate((el) => el.scrollIntoView({ behavior: "instant" }));
  await expect(page.locator("#graph-layer")).toHaveClass(/has-optics/);
  await page.locator("#phase-rail button").last().click();
  const strikes = page.locator(".graph-node__strike");
  const drawn = () => strikes.evaluateAll((lines) => lines.map((line) => line.getBoundingClientRect().width > 2));
  await page.clock.runFor(100);
  expect(await drawn()).toEqual([false, false, false]);
  await page.clock.fastForward(1200);
  expect(await drawn()).toEqual([true, false, false]);
  await page.clock.fastForward(520);
  expect(await drawn()).toEqual([true, true, false]);
  await page.clock.fastForward(1020);
  expect(await drawn()).toEqual([true, true, true]);
  await page.clock.fastForward(2000);
  await expect(page.locator("#pause-control")).toHaveAttribute("aria-label", "Play");
  await expect(page.locator("#story-title")).toHaveText(SCENES[3]);
});

test("Previous, Replay, and Pause provide deterministic manual control", async ({ page }) => {
  await openVerifiedRecorder(page);
  await pause(page);

  await page.locator("#next-control").click();
  await expect(page.locator("#story-title")).toHaveText(SCENES[1]);
  await page.locator("#previous-control").click();
  await expect(page.locator("#story-title")).toHaveText(SCENES[0]);

  await page.locator("#next-control").click();
  await page.locator("#next-control").click();
  await expect(page.locator("#story-title")).toHaveText(SCENES[2]);
  await page.locator("#replay-control").click();
  await expect(page.locator("#story-title")).toHaveText(SCENES[0]);
  await pause(page);

  const frozenTitle = await page.locator("#story-title").innerText();
  await page.waitForTimeout(4_650);
  await expect(page.locator("#story-title")).toHaveText(frozenTitle);
});

test("recorder arrow keys preserve ordinary Tab and Enter button behavior", async ({ page }) => {
  await openVerifiedRecorder(page);
  await pause(page);

  const pauseControl = page.locator("#pause-control");
  await pauseControl.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator("#story-title")).toHaveText(SCENES[1]);
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator("#story-title")).toHaveText(SCENES[0]);

  await pauseControl.focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#previous-control")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.locator("#next-control")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#story-title")).toHaveText(SCENES[1]);
});

test("390 by 844 preserves horizontal bounds and readable causal order", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openVerifiedRecorder(page);
  await pause(page);
  await page.locator("#next-control").click();

  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth ===
        document.documentElement.clientWidth,
    ),
  ).toBe(true);

  await page.locator("#trace-details summary").click();
  const causalItems = page.locator("#dependency-list li");
  expect(await causalItems.count()).toBeGreaterThan(2);
  for (const item of await causalItems.all()) {
    await expect(item).toBeVisible();
    expect(
      await item.evaluate(
        (element) => element.scrollWidth <= element.clientWidth + 1,
      ),
    ).toBe(true);
    expect(
      await item.locator("span").evaluate((element) =>
        Number.parseFloat(getComputedStyle(element).fontSize),
      ),
    ).toBeGreaterThanOrEqual(11.5);
  }

  await testInfo.attach("matchflight-mobile", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("removes spatial transitions while preserving every state announcement", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openVerifiedRecorder(page);
    await pause(page);
    await expect(page.locator("html")).toHaveAttribute("data-motion", "reduced");

    const motion = await page.locator(".story-panel").evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        animationName: style.animationName,
        transform: style.transform,
        transitionDuration: style.transitionDuration,
      };
    });
    expect(motion).toEqual({
      animationName: "none",
      transform: "none",
      transitionDuration: "0s",
    });

    const announcements = [
      await page.locator("#state-announcement").innerText(),
    ];
    for (let index = 1; index < SCENES.length; index += 1) {
      await page.locator("#next-control").click();
      await expect(page.locator("#story-title")).toHaveText(SCENES[index]);
      announcements.push(
        await page.locator("#state-announcement").innerText(),
      );
    }
    expect(new Set(announcements).size).toBe(4);

    const targets = page.locator("[data-retraction-kind] .graph-node__strike");
    await expect(targets).toHaveCount(3);
    expect(await targets.evaluateAll((lines) =>
      lines.every((line) => line.getBoundingClientRect().width > 40),
    )).toBe(true);
    const canvas = page.locator("#signal-field");
    const still = await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
    await page.waitForTimeout(200);
    expect(await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL()) === still).toBe(true);
    await expect(page.locator("#hero-motion")).toBeHidden();
  });
});

test("checksum tamper fails closed without presenting an active phase", async ({ page }) => {
  await page.route("**/demo-sequence.json", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.frames[0].story.caption = `${body.frames[0].story.caption} tampered`;
    await route.fulfill({ response, json: body });
  });

  await page.goto("./");
  const failure = page.locator("#evidence-failure");
  await expect(failure).toBeVisible();
  await expect(failure).toContainText("Evidence sequence unavailable");
  await expect(page.locator("#failure-category")).toHaveText("CHECKSUM_MISMATCH");
  await expect(page.locator(".runtime, #runtime-mode")).toHaveCount(0);
  await expect(page.locator("#flight-recorder")).toBeHidden();
  await expect(page.locator(".receipt-inspector")).toBeHidden();
  await expect(page.locator(".service-handoff")).toBeHidden();
  await expect(page.locator(".second-invariant")).toBeHidden();
  await expect(page.locator("#phase-rail .is-active")).toHaveCount(0);
  await expect(failure.getByRole("link", { name: "Inspect the raw contract" })).toHaveAttribute(
    "href",
    "./demo-sequence.json",
  );
  await expect(failure.locator("pre > code")).toHaveText("npm run generate:static-demo");
  await expect(failure).not.toContainText(/provisional (yes|result)|final (outcome|result)/i);
  expect(
    await failure.evaluate(
      (element) => element.getBoundingClientRect().top < window.innerHeight,
    ),
  ).toBe(true);
});

test("financial authority tamper fails with the exact boundary category", async ({ page }) => {
  await page.route("**/demo-sequence.json", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.authority.financialAuthority = true;
    await route.fulfill({ response, json: body });
  });

  await page.goto("./");
  await expect(page.locator("#evidence-failure")).toBeVisible();
  await expect(page.locator("#failure-category")).toHaveText(
    "AUTHORITY_BOUNDARY_INVALID",
  );
  await expect(page.locator(".service-handoff")).toBeHidden();
  await expect(page.locator("#phase-rail .is-active")).toHaveCount(0);
});

test("the complete interactive journey uses only the exact same-origin request allowlist", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await openVerifiedRecorder(page);
  await pause(page);

  await page.locator("#next-control").click();
  await page.locator("#previous-control").click();
  await page.locator("#next-control").click();
  await page.locator("#next-control").click();
  await page.locator("#next-control").click();
  await page.locator("#receipt-details summary").click();
  await expect(page.locator("#raw-frame")).toBeVisible();
  await page.locator(".authority-strip").scrollIntoViewIfNeeded();
  await page.locator(".second-invariant").scrollIntoViewIfNeeded();
  await page.locator("#replay-control").click();
  await pause(page);
  await page.waitForTimeout(1_500);

  const home = page.getByRole("link", { name: "Sentinel MatchFlight home" });
  await expect(home).toBeVisible();
  await expect(home.locator("img")).toHaveAttribute("alt", "MatchFlight");
  expect(await home.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  const automaticHttpRequests = requests.filter((url) => url.startsWith("http"));
  expect(automaticHttpRequests.length).toBeGreaterThan(8);
  expect(
    automaticHttpRequests.every(
      (url) => new URL(url).origin === expectedOrigin,
    ),
  ).toBe(true);
  const expectedPaths = [
    "/matchflight/",
    "/matchflight/app.js",
    "/matchflight/assets/landing/hero.webm",
    "/matchflight/assets/landing/hero.webp",
    "/matchflight/assets/landing/matchflight.svg",
    "/matchflight/assets/landing/relays.webp",
    "/matchflight/contract.js",
    "/matchflight/demo-sequence.json",
    "/matchflight/fonts/B612-Bold.woff2",
    "/matchflight/fonts/B612-Regular.woff2",
    "/matchflight/fonts/IBMPlexMono-Regular.woff2",
    "/matchflight/health",
    "/matchflight/styles.css",
  ];
  expect(
    [...new Set(automaticHttpRequests.map((url) => new URL(url).pathname))].sort(),
  ).toEqual(expectedPaths);
});

test("accessibility tree names the graph, controls, and parallel causal list", async ({
  page,
}) => {
  await openVerifiedRecorder(page);
  await pause(page);

  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  for (const name of ["Play", "Previous", "Next", "Replay"]) {
    await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await expect(
    page.getByRole("img", { name: "Agent evidence dependency trace" }),
  ).toBeVisible();
  await page.locator("#trace-details summary").click();
  await expect(
    page.getByRole("list", { name: "Text evidence dependency trace" }),
  ).toBeVisible();
  await expect(
    page.getByRole("group", { name: "Contract-derived resolution status" }),
  ).toBeVisible();

  const session = await page.context().newCDPSession(page);
  const tree = await session.send("Accessibility.getFullAXTree");
  const namedRoles = new Set(["button", "link", "image", "heading", "progressbar"]);
  const emptyNamedNodes = tree.nodes.filter(
    (node) =>
      !node.ignored &&
      namedRoles.has(node.role?.value ?? "") &&
      !(node.name?.value ?? "").trim(),
  );
  expect(emptyNamedNodes).toEqual([]);
});

test("computed text contrast passes WCAG AA across normal and failure states", async ({
  page,
}) => {
  await openVerifiedRecorder(page);
  await pause(page);

  await page.locator("#trace-details summary").click();
  await page.getByText("Run locally", { exact: true }).click();
  const normalSelectors = [
    "#hero-title",
    ".hero-summary",
    ".shell-command span",
    ".shell-command code",
    "#phase-rail li",
    "#story-title",
    ".receipt-inspector summary",
    ".receipt-inspector header p",
    "#resolution-path strong",
    "#evidence-rail > *",
    ".recorder-controls button",
    ".authority-strip strong",
    ".authority-strip span",
  ];

  const contrastFailures = await page.evaluate((selectors) => {
    function channels(value: string) {
      const values = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return values.slice(0, 3);
    }
    function luminance(rgb: number[]) {
      const values = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    }
    function background(element: Element) {
      let current: Element | null = element;
      while (current) {
        const color = getComputedStyle(current).backgroundColor;
        if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") return color;
        current = current.parentElement;
      }
      return getComputedStyle(document.body).backgroundColor;
    }

    return selectors.flatMap((selector) =>
      [...document.querySelectorAll(selector)].flatMap((element) => {
        if (!(element instanceof HTMLElement) || !element.checkVisibility()) return [];
        const style = getComputedStyle(element);
        const foreground = channels(style.color);
        const backdrop = channels(background(element));
        const lighter = Math.max(luminance(foreground), luminance(backdrop));
        const darker = Math.min(luminance(foreground), luminance(backdrop));
        const ratio = (lighter + 0.05) / (darker + 0.05);
        const fontSize = Number.parseFloat(style.fontSize);
        const weight = Number.parseInt(style.fontWeight, 10) || 400;
        const large = fontSize >= 24 || (fontSize >= 18.66 && weight >= 700);
        const minimum = large ? 3 : 4.5;
        return ratio + 0.01 < minimum
          ? [{ selector, text: element.innerText.slice(0, 80), ratio, minimum }]
          : [];
      }),
    );
  }, normalSelectors);
  expect(contrastFailures).toEqual([]);

  await page.route("**/demo-sequence.json", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.integrity.checksum = "0".repeat(64);
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  await expect(page.locator("#evidence-failure")).toBeVisible();

  const failureContrast = await page.evaluate(() => {
    function channels(value: string) {
      return (value.match(/[\d.]+/g)?.map(Number) ?? []).slice(0, 3);
    }
    function luminance(rgb: number[]) {
      const values = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    }
    const container = document.querySelector("#evidence-failure");
    if (!(container instanceof HTMLElement)) return [{ element: "missing", ratio: 0 }];
    const background = channels(getComputedStyle(container).backgroundColor);
    return [...container.querySelectorAll("h2, p, a, code")].flatMap(
      (element) => {
        const foreground = channels(getComputedStyle(element).color);
        const lighter = Math.max(luminance(foreground), luminance(background));
        const darker = Math.min(luminance(foreground), luminance(background));
        const ratio = (lighter + 0.05) / (darker + 0.05);
        return ratio + 0.01 < 4.5
          ? [{ element: element.textContent?.slice(0, 80), ratio }]
          : [];
      },
    );
  });
  expect(failureContrast).toEqual([]);
});

test("live region emits one polite announcement per transition and none while paused", async ({
  page,
}) => {
  await openVerifiedRecorder(page);
  await pause(page);
  await page.evaluate(() => {
    const region = document.querySelector("#state-announcement");
    if (!region) throw new Error("live region missing");
    const announcements: string[] = [];
    Object.assign(window, { __matchflightAnnouncements: announcements });
    new MutationObserver(() => announcements.push(region.textContent ?? "")).observe(
      region,
      { childList: true, characterData: true, subtree: true },
    );
  });

  for (let index = 1; index < SCENES.length; index += 1) {
    await page.locator("#next-control").click();
    await expect(page.locator("#story-title")).toHaveText(SCENES[index]);
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as Window & { __matchflightAnnouncements: string[] })
              .__matchflightAnnouncements.length,
        ),
      )
      .toBe(index);
  }

  const beforeWait = await page.evaluate(
    () =>
      (window as Window & { __matchflightAnnouncements: string[] })
        .__matchflightAnnouncements.length,
  );
  await page.waitForTimeout(750);
  expect(
    await page.evaluate(
      () =>
        (window as Window & { __matchflightAnnouncements: string[] })
          .__matchflightAnnouncements.length,
    ),
  ).toBe(beforeWait);
});
