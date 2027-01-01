import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { startServer } from "../src/server.js";
import type {
  EvidenceMapper,
  EvidenceMapProposal,
  EvidenceOpsOperationLog,
} from "../src/evidence-ops-contracts.js";
import { FixtureEvidenceMapper } from "../src/gemini-evidence-mapper.js";

const closeCallbacks: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closeCallbacks.splice(0).map((close) => close()));
});

describe("MatchFlight HTTP surface", () => {
  it("serves a read-only report and health boundary", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/correction-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
    });
    closeCallbacks.push(running.close);

    const health = await fetch(`${running.url}/health`).then((response) => response.json());
    const report = await fetch(`${running.url}/api/report`).then((response) => response.json());
    const htmlResponse = await fetch(running.url);
    const html = await htmlResponse.text();

    expect(health).toMatchObject({ status: "ok", mode: "synthetic-replay", financialAuthority: false });
    expect(report).toMatchObject({ inputCount: 6, counts: { retracted: 1 } });
    expect(html).toContain("Portable state is not valid state.");
    expect(htmlResponse.headers.get("content-security-policy")).toContain("img-src 'self' data:");
  });

  it("serves a deterministic prediction-resolution projection without financial authority", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/correction-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/resolution-demo`);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      formatVersion: "prediction-resolution/v1",
      market: {
        fixtureId: 2_607_002,
        participantId: 1_001,
        question: "Was participant 1001 credited with a goal?",
        displayQuestion: "Did Northstar XI score the recorded goal?",
      },
      resolution: {
        status: "WITHDRAWN_AFTER_CORRECTION",
        provisionalOutcome: "YES",
        finalOutcome: null,
      },
      source: {
        mode: "synthetic-fixture",
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canTrade: false,
        canSign: false,
        canSettle: false,
        canVerifySettlement: false,
      },
    });
  });

  it("presents the correction replay as an inspectable resolution-withdrawal journey", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/correction-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
    });
    closeCallbacks.push(running.close);

    const [html, app] = await Promise.all([
      fetch(running.url).then((response) => response.text()),
      fetch(`${running.url}/app.js`).then((response) => response.text()),
    ]);

    expect(html).toContain("Portable state is not valid state.");
    expect(html).toContain('id="flight-recorder"');
    expect(html).toContain("Synthetic TxLINE-shaped replay");
    expect(html).toContain("No wagering, trading, signing, settlement, custody or financial authority.");
    expect(app).toContain('from "./contract.js"');
    expect(app).toContain("validateDemoSequence");
    expect(app).toContain("DemoContractError");
    expect(app).toContain('fetch("./health"');
    expect(app).toContain('fetch("./demo-sequence.json"');
  });

  it("can fall back to a repository-relative static replay on GitHub Pages", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/correction-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
    });
    closeCallbacks.push(running.close);

    const [html, app] = await Promise.all([
      fetch(running.url).then((response) => response.text()),
      fetch(`${running.url}/app.js`).then((response) => response.text()),
    ]);

    expect(html).toContain('href="./styles.css"');
    expect(html).toContain('src="./app.js"');
    expect(html).toContain('rel="icon" href="data:image/svg+xml,');
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("connect-src 'self'");
    expect(app).toContain('fetch("./demo-sequence.json"');
    expect(app).toContain('fetch("./health"');
    expect(app).toContain("state.reducedMotion");
    expect(app).toContain('document.documentElement.dataset.motion = state.reducedMotion ? "reduced" : "full"');
    expect(app).toContain('recorder.dataset.contractState = "verified"');
    expect(app).toContain('recorder.dataset.contractState = "error"');
    expect(app).toContain("failure.hidden = false");

    const staticHealthUrl = new URL("../public/health", import.meta.url);
    expect(existsSync(staticHealthUrl)).toBe(true);
    if (existsSync(staticHealthUrl)) {
      expect(JSON.parse(readFileSync(staticHealthUrl, "utf8"))).toMatchObject({
        status: "ok",
        mode: "static-replay",
        financialAuthority: false,
      });
    }
  });

  it("offers keyboard-operable controls for pausing and replaying auto-updates", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/correction-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
    });
    closeCallbacks.push(running.close);

    const [html, app] = await Promise.all([
      fetch(running.url).then((response) => response.text()),
      fetch(`${running.url}/app.js`).then((response) => response.text()),
    ]);

    expect(html).toContain('id="pause-control"');
    expect(html).toContain('id="replay-control"');
    expect(html).toContain('aria-atomic="true"');
    expect(html).not.toContain('id="timeline" class="timeline" aria-live');
    expect(html).toContain('id="dependency-list" aria-label="Text evidence dependency trace"');
    expect(app).toContain('getElementById("pause-control")');
    expect(app).toContain('getElementById("previous-control")');
    expect(app).toContain('getElementById("next-control")');
    expect(app).toContain('getElementById("replay-control")');
    expect(app).toContain('controls.pause.addEventListener("click"');
    expect(app).toContain('controls.previous.addEventListener("click"');
    expect(app).toContain('controls.next.addEventListener("click"');
    expect(app).toContain('controls.replay.addEventListener("click"');
    expect(app).toContain("cancelAnimationFrame(animationFrame)");
  });

  it("registers an external output against observed source evidence", async () => {
    const running = await startServer({
      inputPath: new URL("../fixtures/normal-goal.ndjson", import.meta.url).pathname,
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
      writeToken: "test-write-capability",
    });
    closeCallbacks.push(running.close);
    const response = await fetch(`${running.url}/api/outputs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-write-capability",
      },
      body: JSON.stringify({
        outputId: "external.test-alert",
        kind: "notification",
        summary: "External agent emitted a test alert.",
        createdAt: "2026-07-10T18:01:30.000Z",
        dependencies: ["2607001:91:41"],
        parentOutputIds: [],
      }),
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      outputId: "external.test-alert",
      origin: "external-agent",
      status: "active",
    });

    const poisoned = await fetch(`${running.url}/api/outputs`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "{}",
    });
    expect(poisoned.status).toBe(403);

    const crossOrigin = await fetch(`${running.url}/api/outputs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-write-capability",
        Origin: "https://attacker.example",
      },
      body: JSON.stringify({
        outputId: "external.cross-origin",
        kind: "notification",
        summary: "Must be rejected.",
        createdAt: "2026-07-10T18:01:31.000Z",
        dependencies: ["2607001:91:41"],
        parentOutputIds: [],
      }),
    });
    expect(crossOrigin.status).toBe(403);
  });

  it("accepts only bounded replay arrays", async () => {
    const running = await startServer({ port: 0, publicDir: new URL("../public", import.meta.url).pathname });
    closeCallbacks.push(running.close);
    const events = readFileSync(new URL("../fixtures/normal-goal.ndjson", import.meta.url), "utf8")
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));

    const response = await fetch(`${running.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(events),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ inputCount: 2, financialAuthority: false });

    const invalid = await fetch(`${running.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "not-an-array" }),
    });
    expect(invalid.status).toBe(400);

    const falselyLive = structuredClone(events);
    falselyLive[0] = { ...falselyLive[0], source: "txline-live" };
    const mislabeled = await fetch(`${running.url}/api/replay`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(falselyLive),
    });
    expect(mislabeled.status).toBe(400);
    expect(await mislabeled.json()).toMatchObject({
      error: "invalid_request",
      message: "public replay accepts synthetic envelopes only",
    });
  });

  it("serves the EvidenceOps public surface and health descriptor", async () => {
    const running = await startServer({
      port: 0,
      publicDir: new URL("../public", import.meta.url).pathname,
      evidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const redirect = await fetch(`${running.url}/evidenceops`, { redirect: "manual" });
    expect(redirect.status).toBe(308);
    expect(redirect.headers.get("location")).toBe("/evidenceops/");
    const [page, script, styles, font] = await Promise.all([
      fetch(`${running.url}/evidenceops/`),
      fetch(`${running.url}/evidenceops/evidenceops.js`),
      fetch(`${running.url}/evidenceops/evidenceops.css`),
      fetch(`${running.url}/evidenceops/fonts/B612-Regular.woff2`),
    ]);
    const [pageHtml, pageScript] = await Promise.all([page.text(), script.text()]);
    const count = (value: string, needle: string) => value.split(needle).length - 1;

    expect(pageHtml).toContain('id="ready-view"');
    expect(pageHtml).toContain('id="running-view"');
    expect(pageHtml).toContain('id="error-view"');
    expect(pageHtml).toContain('id="editor-view"');
    expect(pageHtml).toContain('id="cascade-panel"');
    expect(pageHtml).toContain('id="experience-announcement"');
    expect(pageHtml).toContain("When a fact changes, find the AI work that can no longer be trusted.");
    expect(pageHtml).toContain('<script src="./evidenceops.js" type="module"></script>');
    expect(count(pageHtml, 'class="button button--primary"')).toBe(1);
    expect(count(pageHtml, 'role="status"')).toBe(2);
    expect(count(pageHtml, 'aria-live="polite"')).toBe(2);

    for (const id of [
      "ready-view",
      "running-view",
      "error-view",
      "editor-view",
      "cascade-panel",
      "correction-review-panel",
      "correction-review-kicker",
      "correction-review-title",
      "correction-review-copy",
      "correction-queue",
      "correction-review-status",
      "correction-review-boundary",
      "download-human-review",
      "experience-announcement",
      "run-live-sample",
      "open-editor",
      "retry-live",
      "edit-after-error",
      "run-fixture-after-error",
      "stage-request",
      "stage-mapper",
      "stage-validation",
      "stage-revision",
    ]) {
      expect(count(pageHtml, `id="${id}"`), `${id} must be unique`).toBe(1);
    }

    expect(pageHtml).toMatch(
      /<button[^>]*id="run-live-sample"[^>]*>Run live evidence check<\/button>/,
    );
    expect(pageHtml).toMatch(
      /<button[^>]*id="open-editor"[^>]*>Build your own workflow<\/button>/,
    );
    expect(pageHtml).toMatch(/<section[^>]*id="running-view"[^>]*hidden/);
    expect(pageHtml).toMatch(/<section[^>]*id="error-view"[^>]*hidden/);
    expect(pageHtml).toContain('id="running-view" class="experience-view running-view" aria-labelledby="running-title" hidden');
    expect(pageHtml).toContain('id="error-view" class="experience-view error-view" aria-labelledby="error-title" hidden');
    expect(pageHtml).toContain('<h2 id="error-title" tabindex="-1">');
    expect(pageHtml).toContain('<h2 id="cascade-title" tabindex="-1">');
    expect(pageHtml).toContain(
      '<p id="experience-announcement" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>',
    );
    expect(pageHtml).toContain("Gemini maps");
    expect(pageHtml).toContain("MatchFlight validates");
    expect(pageHtml).toContain("Human resolves");
    expect(pageHtml).toContain("15% renewal discount");
    expect(pageHtml).toContain("10% renewal discount");
    expect(pageHtml).toContain('<button id="retry-live" class="button button--quiet" type="button">Retry live service</button>');
    expect(pageHtml).toContain('<button id="edit-after-error" class="button button--quiet" type="button">Edit workflow</button>');
    expect(pageHtml).toContain('<button id="run-fixture-after-error" class="button button--fixture" type="button" hidden>Run labeled fixture</button>');
    expect(count(pageHtml, 'data-state="waiting"')).toBe(4);
    expect(pageHtml).toContain("Waiting for request");
    expect(pageHtml).toContain("Waiting for mapper");
    expect(pageHtml).toContain("Waiting for validation");
    expect(pageHtml).toContain("Waiting for revision");

    expect(pageScript).toContain('from "./experience-state.js"');
    expect(pageScript).toContain('from "./evidenceops-client.js"');
    expect(pageScript).toContain('from "./workflow-editor.js"');
    expect(pageScript).toContain('from "./cascade-renderer.js"');
    expect(pageScript).not.toContain('byId("downstream-outputs")');
    expect(pageScript).not.toContain("parseOutputs(");
    expect(pageScript).not.toContain('split("|")');
    expect(page.headers.get("content-security-policy")).toContain("connect-src 'self'");
    expect(script.headers.get("content-type")).toContain("text/javascript");
    expect(styles.headers.get("content-type")).toContain("text/css");
    expect(font.headers.get("content-type")).toBe("font/woff2");

    const health = await fetch(`${running.url}/health`).then((item) => item.json());
    expect(health).toMatchObject({
      evidenceOps: {
        configured: true,
        liveCallVerified: false,
        provider: "local-fixture",
        mode: "fixture",
      },
    });
  });

  it("fails the EvidenceOps endpoint closed on origin, media type, and capability", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
      evidenceOpsAccessToken: "test-evidenceops-capability",
    });
    closeCallbacks.push(running.close);

    const crossOrigin = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-evidenceops-capability",
        Origin: "https://attacker.example",
      },
      body: "{}",
    });
    expect(crossOrigin.status).toBe(403);

    const missingCapability = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    expect(missingCapability.status).toBe(403);

    const wrongMedia = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: { Authorization: "Bearer test-evidenceops-capability" },
      body: "{}",
    });
    expect(wrongMedia.status).toBe(415);
  });

  it("aborts a mapper and returns a bounded failure at the EvidenceOps deadline", async () => {
    let observedSignal: AbortSignal | undefined;
    const descriptor = {
      provider: "local-fixture" as const,
      mode: "fixture" as const,
      model: "never-completes-v1",
    };
    const mapper: EvidenceMapper = {
      descriptor,
      propose: (_request, options) => {
        observedSignal = options?.signal;
        return new Promise<EvidenceMapProposal>(() => {});
      },
    };
    const logs: EvidenceOpsOperationLog[] = [];
    const running = await startServer({
      port: 0,
      evidenceMapper: mapper,
      evidenceOpsLogger: (record) => logs.push(record),
      evidenceOpsRequestTimeoutMs: 20,
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formatVersion: "evidenceops-request/v1",
        workflowName: "Customer renewal quote",
        sourceKey: "pricing-policy",
        originalSource: "Renewal discount: 15%.",
        correctedSource: "Renewal discount: 10%.",
        downstreamOutputs: [
          {
            outputId: "renewal-email",
            kind: "customer-message",
            summary: "Quoted old discount",
          },
        ],
      }),
    });

    expect(response.status).toBe(504);
    expect(await response.json()).toMatchObject({
      error: "evidence_mapper_timeout",
      message: expect.stringContaining("request deadline"),
    });
    expect(observedSignal?.aborted).toBe(true);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      event: "evidenceops.failed",
      errorType: "EvidenceOpsDeadlineError",
    });
  });
});
