import { readFile } from "node:fs/promises";

import { chromium } from "@playwright/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  SAMPLE_WORKFLOW,
  createDefaultOutput,
  createRequestFromDraft,
  moveOutput,
} from "../web/evidenceops/workflow-editor.js";
import {
  buildCascadeLayers,
  createBoundedSourceDiff,
} from "../web/evidenceops/cascade-renderer.js";

const workflowEditorSource = await readFile(
  new URL("../web/evidenceops/workflow-editor.js", import.meta.url),
  "utf8",
);
const evidenceOpsStyles = await readFile(
  new URL("../web/evidenceops/evidenceops.css", import.meta.url),
  "utf8",
);
const cascadeRendererSource = await readFile(
  new URL("../web/evidenceops/cascade-renderer.js", import.meta.url),
  "utf8",
);
const evidenceOpsPageHtml = await readFile(
  new URL("../web/evidenceops/index.html", import.meta.url),
  "utf8",
);
const evidenceOpsControllerSource = await readFile(
  new URL("../web/evidenceops/evidenceops.js", import.meta.url),
  "utf8",
);
const experienceStateSource = await readFile(
  new URL("../web/evidenceops/experience-state.js", import.meta.url),
  "utf8",
);
const evidenceOpsClientSource = await readFile(
  new URL("../web/evidenceops/evidenceops-client.js", import.meta.url),
  "utf8",
);
const correctionReviewSource = await readFile(
  new URL("../web/evidenceops/correction-review.js", import.meta.url),
  "utf8",
);

function dataModuleUrl(source: string): string {
  return `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
}

const workflowEditorModuleUrl = dataModuleUrl(workflowEditorSource);
const cascadeRendererModuleUrl = dataModuleUrl(cascadeRendererSource);
const experienceStateModuleUrl = dataModuleUrl(experienceStateSource);
const evidenceOpsClientModuleUrl = dataModuleUrl(evidenceOpsClientSource);
const correctionReviewModuleUrl = dataModuleUrl(correctionReviewSource);
const evidenceOpsControllerModuleUrl = dataModuleUrl(
  evidenceOpsControllerSource
    .replaceAll('from "./experience-state.js"', `from "${experienceStateModuleUrl}"`)
    .replaceAll('from "./evidenceops-client.js"', `from "${evidenceOpsClientModuleUrl}"`)
    .replaceAll('from "./workflow-editor.js"', `from "${workflowEditorModuleUrl}"`)
    .replaceAll('from "./cascade-renderer.js"', `from "${cascadeRendererModuleUrl}"`)
    .replaceAll('from "./correction-review.js"', `from "${correctionReviewModuleUrl}"`),
);

function workflowEditorHarness(): string {
  return `<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>${evidenceOpsStyles}</style>
      </head>
      <body>
        <main class="ops-shell">
          <div class="intake-grid">
            <section id="editor-view" class="experience-view form-panel">
              <form id="evidence-form" novalidate>
                <div class="field-row field-row--two">
                  <label><span>Workflow name</span><input id="workflow-name" maxlength="120" required /></label>
                  <label><span>Source key</span><input id="source-key" maxlength="128" pattern="[a-zA-Z0-9._:\\-]+" required /></label>
                </div>
                <div class="field-row field-row--two">
                  <label><span>Original source</span><textarea id="original-source" maxlength="10000" required></textarea></label>
                  <label><span>Corrected source</span><textarea id="corrected-source" maxlength="10000" required></textarea></label>
                </div>
                <div class="output-editor-heading">
                  <div><span>Downstream outputs</span><p>One to twelve bounded candidates.</p></div>
                  <button id="add-output" class="button button--quiet" type="button">Add output</button>
                </div>
                <div id="output-rows" class="output-rows"></div>
                <p id="editor-status" class="form-status" role="status"></p>
                <div class="form-actions">
                  <button class="button button--primary" type="submit">Run live evidence check</button>
                  <button id="clear-workflow" class="button button--quiet" type="button">Clear workflow</button>
                </div>
              </form>
            </section>
            <aside class="process-panel">Deterministic boundary</aside>
          </div>
        </main>
        <script type="module">
          import { createWorkflowEditor, SAMPLE_WORKFLOW } from "${workflowEditorModuleUrl}";
          window.workflowEditor = createWorkflowEditor({
            root: document.getElementById("editor-view"),
            initialDraft: structuredClone(SAMPLE_WORKFLOW),
          });
          window.workflowEditorReady = true;
        </script>
      </body>
    </html>`;
}

async function openWorkflowEditorPage(viewport = { width: 1200, height: 900 }) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport });
  await page.setContent(workflowEditorHarness(), { waitUntil: "load" });
  await page.waitForFunction(
    () => Reflect.get(window, "workflowEditorReady") === true,
  );
  return { browser, page };
}

function cascadeRendererHarness(
  request: unknown,
  result: unknown,
  reducedMotion = true,
): string {
  const payload = Buffer.from(JSON.stringify({ request, result })).toString("base64");
  return `<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>${evidenceOpsStyles}</style>
      </head>
      <body>
        <main class="ops-shell">
          <section id="cascade-panel" class="cascade-panel" aria-labelledby="cascade-title">
            <header class="section-heading">
              <span>Validated correction / causal order</span>
              <h2 id="cascade-title">Every affected decision changes with the source</h2>
            </header>
            <div id="source-diff" class="source-diff"></div>
            <div id="cascade-graph" class="cascade-graph" role="img" aria-label="Validated correction dependency graph"></div>
            <ol id="cascade-text" class="cascade-text" aria-label="Text correction cascade"></ol>
            <button id="skip-cascade" class="text-button" type="button">Show final state</button>
          </section>
        </main>
        <script type="module">
          import { renderCascade } from "${cascadeRendererModuleUrl}";
          const payload = JSON.parse(atob("${payload}"));
          window.cascadeCompleteCount = 0;
          window.cascadeHandle = renderCascade({
            root: document.getElementById("cascade-panel"),
            request: payload.request,
            result: payload.result,
            reducedMotion: ${String(reducedMotion)},
            onComplete() {
              window.cascadeCompleteCount += 1;
            },
          });
          window.cascadeRendererReady = true;
        </script>
      </body>
    </html>`;
}

async function openCascadeRendererPage(
  request: unknown,
  result: unknown,
  viewport = { width: 1200, height: 900 },
  reducedMotion = true,
) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport });
  await page.setContent(
    cascadeRendererHarness(request, result, reducedMotion),
    { waitUntil: "load" },
  );
  await page.waitForFunction(
    () => Reflect.get(window, "cascadeRendererReady") === true,
  );
  return { browser, page };
}

type ControllerRenderFailure = "receipt-url" | "cascade-render";

function controllerRenderFailureHarness(
  failurePoint: ControllerRenderFailure,
): string {
  const encodedEvents = Buffer.from(JSON.stringify(successfulEvents)).toString("base64");
  const failureSetup = failurePoint === "receipt-url"
    ? `
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value() {
          window.controllerRenderFailureTriggered = true;
          throw new Error("private receipt URL failure must not cross the boundary");
        },
      });
      window.matchMedia = () => ({ matches: true });
    `
    : `
      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        value() {
          return "blob:null/validated-result-receipt";
        },
      });
      window.matchMedia = () => {
        window.controllerRenderFailureTriggered = true;
        throw new Error("private cascade render failure must not cross the boundary");
      };
    `;
  const bootstrap = `
    <script>
      window.receiptRevokeCount = 0;
      Object.defineProperty(URL, "revokeObjectURL", {
        configurable: true,
        value() {
          window.receiptRevokeCount += 1;
        },
      });
      ${failureSetup}
      const controllerEvents = JSON.parse(atob("${encodedEvents}"));
      const controllerNdjson = controllerEvents
        .map((event) => JSON.stringify(event))
        .join("\\n") + "\\n";
      window.fetch = async (path) => {
        if (String(path) === "/health") {
          return new Response(JSON.stringify({
            status: "ok",
            evidenceOps: {
              configured: true,
              liveCallVerified: false,
              fixtureAvailable: true,
              provider: "local-fixture",
              mode: "fixture",
              model: "deterministic-sample-v1",
            },
          }), { headers: { "Content-Type": "application/json" } });
        }
        if (String(path) === "/api/evidenceops/fixture") {
          return new Response(controllerNdjson, {
            headers: { "Content-Type": "application/x-ndjson" },
          });
        }
        return new Response(JSON.stringify({ error: "not_found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      };
    </script>
    <script type="module" src="${evidenceOpsControllerModuleUrl}"></script>
  `;

  return evidenceOpsPageHtml
    .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*\/>/, "")
    .replace(
      '<link rel="stylesheet" href="./evidenceops.css" />',
      `<style>${evidenceOpsStyles}</style>`,
    )
    .replace(
      '<script src="./evidenceops.js" type="module"></script>',
      bootstrap,
    );
}

async function openControllerRenderFailurePage(
  failurePoint: ControllerRenderFailure,
) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(controllerRenderFailureHarness(failurePoint), {
    waitUntil: "load",
  });
  await page.waitForFunction(() => {
    const button = document.getElementById("run-live-sample");
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  return { browser, page };
}

type ControllerMode = "vertex-ai" | "fixture";

function controllerMilestoneHarness(mode: ControllerMode): string {
  const events = structuredClone(successfulEvents);
  const mapper = mode === "vertex-ai"
    ? {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
        resolvedModelVersion: "gemini-2.5-flash-001",
      }
    : {
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
        resolvedModelVersion: "deterministic-sample-v1",
      };
  events[1]!.mapper = mapper;
  events[4]!.result.mapper = {
    ...events[4]!.result.mapper,
    ...mapper,
  };

  const encodedEvents = Buffer.from(JSON.stringify(events)).toString("base64");
  const path = mode === "vertex-ai"
    ? "/api/evidenceops"
    : "/api/evidenceops/fixture";
  const bootstrap = `
    <script>
      window.matchMedia = () => ({ matches: true });
      const controllerEvents = JSON.parse(atob("${encodedEvents}"));
      const encoder = new TextEncoder();
      let streamController = null;
      let nextEvent = 0;
      window.releaseControllerEvent = () => {
        if (streamController === null || nextEvent >= controllerEvents.length) {
          return false;
        }
        streamController.enqueue(
          encoder.encode(JSON.stringify(controllerEvents[nextEvent]) + "\\n"),
        );
        nextEvent += 1;
        if (nextEvent === controllerEvents.length) streamController.close();
        return true;
      };
      window.fetch = async (requestedPath) => {
        if (String(requestedPath) === "/health") {
          return new Response(JSON.stringify({
            status: "ok",
            evidenceOps: {
              configured: true,
              liveCallVerified: false,
              fixtureAvailable: true,
              provider: "${mapper.provider}",
              mode: "${mode}",
              model: "${mapper.model}",
            },
          }), { headers: { "Content-Type": "application/json" } });
        }
        if (String(requestedPath) === "${path}") {
          return new Response(new ReadableStream({
            start(controller) {
              streamController = controller;
              window.controllerStreamReady = true;
            },
          }), { headers: { "Content-Type": "application/x-ndjson" } });
        }
        return new Response(JSON.stringify({ error: "not_found" }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        });
      };
    </script>
    <script type="module" src="${evidenceOpsControllerModuleUrl}"></script>
  `;

  return evidenceOpsPageHtml
    .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*\/>/, "")
    .replace(
      '<link rel="stylesheet" href="./evidenceops.css" />',
      `<style>${evidenceOpsStyles}</style>`,
    )
    .replace(
      '<script src="./evidenceops.js" type="module"></script>',
      bootstrap,
    );
}

async function openControllerMilestonePage(mode: ControllerMode) {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(controllerMilestoneHarness(mode), { waitUntil: "load" });
  await page.waitForFunction(() => {
    const button = document.getElementById("run-live-sample");
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  return { browser, page };
}

function controllerPreflightRecoveryHarness(): string {
  const events = structuredClone(successfulEvents);
  const fixtureMapper = {
    provider: "local-fixture",
    mode: "fixture",
    model: "deterministic-sample-v1",
    resolvedModelVersion: "deterministic-sample-v1",
  };
  events[1]!.mapper = fixtureMapper;
  events[4]!.result.mapper = {
    ...events[4]!.result.mapper,
    ...fixtureMapper,
  };
  const encodedEvents = Buffer.from(JSON.stringify(events)).toString("base64");
  const bootstrap = `
    <script>
      window.matchMedia = () => ({ matches: true });
      const fixtureEvents = JSON.parse(atob("${encodedEvents}"));
      const fixtureNdjson = fixtureEvents
        .map((event) => JSON.stringify(event))
        .join("\\n") + "\\n";
      window.controllerHealthRequests = [];
      window.controllerApiRequests = [];
      window.resolveControllerHealth = (index, evidenceOps) => {
        const request = window.controllerHealthRequests[index];
        if (!request || request.settled) return false;
        request.settled = true;
        request.resolve(new Response(JSON.stringify({
          status: "ok",
          evidenceOps,
        }), { headers: { "Content-Type": "application/json" } }));
        return true;
      };
      window.rejectControllerHealth = (index, message) => {
        const request = window.controllerHealthRequests[index];
        if (!request || request.settled) return false;
        request.settled = true;
        request.reject(new Error(message));
        return true;
      };
      window.fetch = (requestedPath, init = {}) => {
        const path = String(requestedPath);
        if (path === "/health") {
          return new Promise((resolve, reject) => {
            window.controllerHealthRequests.push({
              resolve,
              reject,
              signal: init.signal,
              settled: false,
            });
          });
        }
        window.controllerApiRequests.push({
          path,
          method: init.method ?? "GET",
          headers: Object.fromEntries(new Headers(init.headers).entries()),
          body: init.body ?? null,
        });
        if (path === "/api/evidenceops/fixture") {
          return Promise.resolve(new Response(fixtureNdjson, {
            headers: { "Content-Type": "application/x-ndjson" },
          }));
        }
        return Promise.resolve(new Response(JSON.stringify({
          error: "private live failure must stay bounded",
        }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }));
      };
    </script>
    <script type="module" src="${evidenceOpsControllerModuleUrl}"></script>
  `;

  return evidenceOpsPageHtml
    .replace(/\s*<meta http-equiv="Content-Security-Policy"[^>]*\/>/, "")
    .replace(
      '<link rel="stylesheet" href="./evidenceops.css" />',
      `<style>${evidenceOpsStyles}</style>`,
    )
    .replace(
      '<script src="./evidenceops.js" type="module"></script>',
      bootstrap,
    );
}

async function openControllerPreflightRecoveryPage() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent(controllerPreflightRecoveryHarness(), {
    waitUntil: "load",
  });
  await page.waitForFunction(
    () => Reflect.get(window, "controllerHealthRequests")?.length === 1,
  );
  return { browser, page };
}

const {
  createExperienceState,
  transitionExperience,
} = await import("../web/evidenceops/experience-state.js");
const {
  EvidenceOpsProtocolError,
  consumeEvidenceOpsStream,
  inspectEvidenceOpsRuntime,
  runEvidenceOpsRequest,
} = await import("../web/evidenceops/evidenceops-client.js");

const successfulEvents = [
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 1,
    occurredAt: "2026-07-22T12:00:00.000Z",
    type: "request.accepted",
    candidateOutputCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 2,
    occurredAt: "2026-07-22T12:00:01.000Z",
    type: "mapper.completed",
    mapper: {
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
    },
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 3,
    occurredAt: "2026-07-22T12:00:02.000Z",
    type: "graph.validated",
    outputCount: 3,
    edgeCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 4,
    occurredAt: "2026-07-22T12:00:03.000Z",
    type: "revision.applied",
    retractedOutputCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 5,
    occurredAt: "2026-07-22T12:00:04.000Z",
    type: "run.completed",
    result: {
      formatVersion: "evidenceops-result/v1",
      runId: "evidenceops-browser-run-1",
      executedAt: "2026-07-22T12:00:04.000Z",
      workflowName: "Customer renewal quote",
      sourceKey: "pricing-policy",
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
        resolvedModelVersion: "gemini-2.5-flash-001",
        usage: {
          promptTokenCount: 120,
          candidatesTokenCount: 48,
          totalTokenCount: 168,
        },
      },
      mapSummary: "Three outputs depend on the corrected pricing source.",
      revisions: {
        original: {
          revision: 1,
          sourceIdentity: "pricing-policy:1",
          semanticDigest: "a".repeat(64),
        },
        corrected: {
          revision: 2,
          sourceIdentity: "pricing-policy:2",
          semanticDigest: "b".repeat(64),
        },
      },
      outputs: [
        {
          outputId: "renewal-email",
          kind: "customer-message",
          summary: "Quoted superseded discount",
          dependsOnSource: true,
          parentOutputIds: [],
          status: "retracted",
        },
        {
          outputId: "account-note",
          kind: "crm-note",
          summary: "Recorded discounted total",
          dependsOnSource: false,
          parentOutputIds: ["renewal-email"],
          status: "retracted",
        },
        {
          outputId: "forecast-rollup",
          kind: "forecast",
          summary: "Included renewal value",
          dependsOnSource: false,
          parentOutputIds: ["account-note"],
          status: "retracted",
        },
      ],
      outcome: {
        decision: "RETRACT_DEPENDENTS",
        reason: "SOURCE_SEMANTIC_SUPERSEDED",
        retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"],
      },
      receipt: {
        receiptId: "c".repeat(64),
        decision: "RETRACT_DEPENDENTS",
        reasonCodes: ["SEMANTIC_DIGEST_CHANGED"],
        sourceIdentity: "pricing-policy:2",
        supersedesSourceIdentity: "pricing-policy:1",
        retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"],
        scope: "data_use_only",
        financialAuthority: false,
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canSign: false,
        canSettle: false,
        canMoveFunds: false,
        inputRetention: "none",
        rawCustomerTextLogged: false,
      },
    },
  },
];

const failedEvents = [
  successfulEvents[0],
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 2,
    occurredAt: "2026-07-22T12:00:01.000Z",
    type: "run.failed",
    failedStage: "mapper",
    reasonCode: "MAPPER_UNAVAILABLE",
    retryable: true,
    mapper: {
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
    },
  },
];

const validatedRequest = {
  formatVersion: "evidenceops-request/v1",
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
  correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
  downstreamOutputs: [
    {
      outputId: "renewal-email",
      kind: "customer-message",
      summary: "Quoted superseded discount",
    },
    {
      outputId: "account-note",
      kind: "crm-note",
      summary: "Recorded discounted total",
    },
    {
      outputId: "forecast-rollup",
      kind: "forecast",
      summary: "Included renewal value",
    },
  ],
};

const validatedResult = structuredClone(successfulEvents[4].result);

function cloneSuccessfulEvents(): Array<Record<string, unknown>> {
  return structuredClone(successfulEvents) as Array<Record<string, unknown>>;
}

function privateAbortError(): Error {
  const error = new Error("private abort reason must not cross the boundary");
  error.name = "AbortError";
  return error;
}

function ndjsonResponse(
  events: readonly unknown[],
  init: ResponseInit = {},
): Response {
  return new Response(
    `${events.map((event) => JSON.stringify(event)).join("\n")}\n`,
    {
      ...init,
      headers: {
        "Content-Type": "application/x-ndjson",
        ...Object.fromEntries(new Headers(init.headers).entries()),
      },
    },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("EvidenceOps validated correction cascade", () => {
  it("orders direct before transitive retractions", () => {
    expect(buildCascadeLayers(validatedResult)).toEqual([
      ["renewal-email"],
      ["account-note"],
      ["forecast-rollup"],
    ]);
  });

  it("keeps unaffected outputs visible outside the cascade", () => {
    const result = structuredClone(validatedResult);
    result.outputs.push({
      outputId: "unrelated-note",
      kind: "note",
      summary: "Not pricing dependent",
      dependsOnSource: false,
      parentOutputIds: [],
      status: "unaffected",
    });
    expect(buildCascadeLayers(result)).toEqual([
      ["renewal-email"],
      ["account-note"],
      ["forecast-rollup"],
    ]);
  });

  it("places branching dependencies in the first eligible layer", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      result.outputs[0],
      {
        ...result.outputs[1],
        parentOutputIds: ["renewal-email"],
      },
      {
        ...result.outputs[2],
        outputId: "owner-alert",
        parentOutputIds: ["renewal-email"],
      },
      {
        ...result.outputs[2],
        outputId: "forecast-rollup",
        parentOutputIds: ["account-note", "owner-alert"],
      },
    ];

    expect(buildCascadeLayers(result)).toEqual([
      ["renewal-email"],
      ["account-note", "owner-alert"],
      ["forecast-rollup"],
    ]);
  });

  it("keeps multiple direct nodes in result output order", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      {
        ...result.outputs[2],
        outputId: "direct-second",
        dependsOnSource: true,
        parentOutputIds: [],
      },
      {
        ...result.outputs[1],
        outputId: "joined-output",
        parentOutputIds: ["direct-second", "direct-first"],
      },
      {
        ...result.outputs[0],
        outputId: "direct-first",
      },
    ];

    expect(buildCascadeLayers(result)).toEqual([
      ["direct-second", "direct-first"],
      ["joined-output"],
    ]);
  });

  it("places a direct-source child after its retracted parent", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      {
        ...result.outputs[1],
        outputId: "direct-child",
        dependsOnSource: true,
        parentOutputIds: ["direct-parent"],
      },
      {
        ...result.outputs[0],
        outputId: "direct-parent",
        parentOutputIds: [],
      },
    ];

    expect(buildCascadeLayers(result)).toEqual([
      ["direct-parent"],
      ["direct-child"],
    ]);
  });

  it("returns no cascade layers when no output was retracted", () => {
    const result = structuredClone(validatedResult);
    result.outputs = result.outputs.map((output) => ({
      ...output,
      dependsOnSource: false,
      status: "unaffected",
    }));
    result.outcome.retractedOutputIds = [];
    result.receipt.retractedOutputIds = [];

    expect(buildCascadeLayers(result)).toEqual([]);
  });

  it("rejects an empty validated result instead of treating it as zero impact", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [];

    expect(() => buildCascadeLayers(result)).toThrow(/at least 1 output/i);
  });

  it("rejects an unknown parent clearly", () => {
    const result = structuredClone(validatedResult);
    result.outputs[1].parentOutputIds = ["unknown-output"];

    expect(() => buildCascadeLayers(result)).toThrow(/unknown parent/i);
  });

  it("rejects an unresolved or cyclic retracted graph with the exact message", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      {
        ...result.outputs[0],
        dependsOnSource: false,
        parentOutputIds: ["account-note"],
      },
      {
        ...result.outputs[1],
        parentOutputIds: ["renewal-email"],
      },
    ];

    expect(() => buildCascadeLayers(result)).toThrow(
      "Validated result contains an unresolved dependency graph",
    );
  });

  it("uses stable result output order to break ties within a layer", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      result.outputs[0],
      {
        ...result.outputs[2],
        outputId: "z-last-by-label",
        parentOutputIds: ["renewal-email"],
      },
      {
        ...result.outputs[1],
        outputId: "a-first-by-label",
        parentOutputIds: ["renewal-email"],
      },
    ];

    expect(buildCascadeLayers(result)).toEqual([
      ["renewal-email"],
      ["z-last-by-label", "a-first-by-label"],
    ]);
  });

  it("ignores unaffected and active parents only when a retracted path seeds the node", () => {
    const result = structuredClone(validatedResult);
    result.outputs = [
      result.outputs[0],
      {
        ...result.outputs[1],
        outputId: "unaffected-parent",
        parentOutputIds: [],
        status: "unaffected",
      },
      {
        ...result.outputs[1],
        outputId: "active-parent",
        parentOutputIds: [],
        status: "active",
      },
      {
        ...result.outputs[2],
        parentOutputIds: [
          "unaffected-parent",
          "renewal-email",
          "active-parent",
        ],
      },
    ];

    expect(buildCascadeLayers(result)).toEqual([
      ["renewal-email"],
      ["forecast-rollup"],
    ]);

    result.outputs[3].parentOutputIds = ["unaffected-parent", "active-parent"];
    expect(() => buildCascadeLayers(result)).toThrow(
      "Validated result contains an unresolved dependency graph",
    );
  });

  it("rejects duplicate, oversized, and unbounded output identifiers", () => {
    const duplicate = structuredClone(validatedResult);
    duplicate.outputs[1].outputId = "renewal-email";
    expect(() => buildCascadeLayers(duplicate)).toThrow(/unique/i);

    const tooMany = structuredClone(validatedResult);
    tooMany.outputs = Array.from({ length: 13 }, (_, index) => ({
      ...tooMany.outputs[0],
      outputId: `output-${index}`,
    }));
    expect(() => buildCascadeLayers(tooMany)).toThrow(/at most 12/i);

    const longId = structuredClone(validatedResult);
    longId.outputs[0].outputId = "o".repeat(129);
    expect(() => buildCascadeLayers(longId)).toThrow(/bounded identifier/i);
  });

  it("bounds long source context without model interpretation", () => {
    const original = `${"A".repeat(200)}15%${"B".repeat(200)}`;
    const corrected = `${"A".repeat(200)}10%${"B".repeat(200)}`;
    const diff = createBoundedSourceDiff(original, corrected, 40);
    expect(diff.original.changed).toBe("5");
    expect(diff.corrected.changed).toBe("0");
    expect(diff.original.before.length).toBeLessThanOrEqual(40);
    expect(diff.original.after.length).toBeLessThanOrEqual(40);
  });

  it("represents identical strings with empty changed spans", () => {
    expect(createBoundedSourceDiff("same source", "same source", 20)).toEqual({
      original: {
        before: "same source",
        changed: "",
        after: "",
        full: "same source",
      },
      corrected: {
        before: "same source",
        changed: "",
        after: "",
        full: "same source",
      },
    });
  });

  it("keeps empty insertion and deletion spans exact", () => {
    const deletion = createBoundedSourceDiff("abcXdef", "abcdef");
    expect(deletion.original).toMatchObject({
      before: "abc",
      changed: "X",
      after: "def",
    });
    expect(deletion.corrected.changed).toBe("");

    const insertion = createBoundedSourceDiff("abcdef", "abcXdef");
    expect(insertion.original.changed).toBe("");
    expect(insertion.corrected).toMatchObject({
      before: "abc",
      changed: "X",
      after: "def",
    });
  });

  it("keeps emoji substitutions on complete Unicode code-point boundaries", () => {
    const diff = createBoundedSourceDiff("A😀B", "A😁B", 1);

    expect(diff.original).toEqual({
      before: "A",
      changed: "😀",
      after: "B",
      full: "A😀B",
    });
    expect(diff.corrected).toEqual({
      before: "A",
      changed: "😁",
      after: "B",
      full: "A😁B",
    });
    expect(Array.from(diff.original.changed)).toEqual(["😀"]);
    expect(Array.from(diff.corrected.changed)).toEqual(["😁"]);
  });

  it.each([
    -1,
    0.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    1_001,
  ])("rejects invalid or excessive diff context %s", (contextLength) => {
    expect(() => createBoundedSourceDiff("old", "new", contextLength)).toThrow(
      /context length/i,
    );
  });

  it("accepts zero and the maximum bounded diff context", () => {
    const zero = createBoundedSourceDiff("old", "new", 0);
    expect(zero.original.before).toBe("");
    expect(zero.original.after).toBe("");
    expect(createBoundedSourceDiff("old", "new", 1_000).original.full).toBe("old");
  });

  it("requires source strings and returns only exact source spans plus full text", () => {
    expect(() => createBoundedSourceDiff(null, "new")).toThrow(/strings/i);
    expect(() => createBoundedSourceDiff("old", undefined)).toThrow(/strings/i);

    const original = "Policy says <strong>fifteen percent</strong>.";
    const corrected = "Policy says <strong>ten percent</strong>.";
    const diff = createBoundedSourceDiff(original, corrected);
    expect(Object.keys(diff)).toEqual(["original", "corrected"]);
    expect(Object.keys(diff.original)).toEqual(["before", "changed", "after", "full"]);
    expect(diff.original.full).toBe(original);
    expect(diff.corrected.full).toBe(corrected);
    expect(diff).not.toHaveProperty("summary");
  });

  it("renders user strings as text, shows unaffected outputs, and completes once", async () => {
    const request = structuredClone(validatedRequest);
    request.originalSource = '<script>window.cascadeInjected = true</script>15%';
    request.correctedSource = '<script>window.cascadeInjected = true</script>10%';
    const result = structuredClone(validatedResult);
    result.outputs[0].summary = '<img src=x onerror="window.cascadeInjected = true">';
    result.outputs.push({
      outputId: "unrelated-note",
      kind: "note",
      summary: "Not pricing dependent",
      dependsOnSource: false,
      parentOutputIds: [],
      status: "unaffected",
    });
    const { browser, page } = await openCascadeRendererPage(request, result);

    try {
      expect(await page.locator("#cascade-panel img, #cascade-panel script").count()).toBe(0);
      expect(await page.locator(".cascade-output__summary").first().textContent())
        .toBe(result.outputs[0].summary);
      expect(await page.locator(".source-diff__full pre").first().textContent())
        .toBe(request.originalSource);
      expect(await page.locator(".cascade-unaffected .cascade-output").count()).toBe(1);
      expect(await page.locator("#cascade-text li").count()).toBe(result.outputs.length);
      expect(await page.locator("#cascade-text").textContent())
        .toContain("Depends on output renewal-email");
      expect(await page.locator(".cascade-output[data-status='retracted']").count()).toBe(3);
      expect(await page.locator(".cascade-output[data-status='unaffected']").count()).toBe(1);
      expect(await page.evaluate(() => Reflect.get(window, "cascadeInjected"))).toBeUndefined();
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(1);

      await page.evaluate(() => {
        const handle = Reflect.get(window, "cascadeHandle");
        handle.finish();
        handle.finish();
        handle.cleanup();
      });
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(1);
    } finally {
      await browser.close();
    }
  });

  it("uses only safe DOM construction APIs for rendered result strings", () => {
    expect(cascadeRendererSource).not.toMatch(/\.innerHTML\b|insertAdjacentHTML/);
    expect(cascadeRendererSource).toMatch(/\.textContent\s*=/);
  });

  it("keeps the cascade readable without horizontal overflow at target widths", async () => {
    const result = structuredClone(validatedResult);
    const longId = "r".repeat(128);
    result.outputs[0].outputId = longId;
    result.outputs[0].summary = "S".repeat(500);
    result.outputs[1].parentOutputIds = [longId];
    result.outcome.retractedOutputIds[0] = longId;
    result.receipt.retractedOutputIds[0] = longId;
    const { browser, page } = await openCascadeRendererPage(
      validatedRequest,
      result,
      { width: 1440, height: 900 },
    );

    try {
      for (const width of [1440, 901, 760, 390]) {
        await page.setViewportSize({ width, height: 900 });
        const layout = await page.evaluate(() => {
          const selectors = [
            ".cascade-panel",
            ".source-diff",
            ".cascade-graph",
            ".cascade-text",
          ];
          return {
            documentClientWidth: document.documentElement.clientWidth,
            documentScrollWidth: document.documentElement.scrollWidth,
            regions: selectors.map((selector) => {
              const element = document.querySelector(selector);
              if (!(element instanceof HTMLElement)) {
                throw new Error(`Missing cascade region: ${selector}`);
              }
              return {
                selector,
                clientWidth: element.clientWidth,
                scrollWidth: element.scrollWidth,
              };
            }),
          };
        });

        expect(layout.documentScrollWidth, `${width}px document overflow`)
          .toBeLessThanOrEqual(layout.documentClientWidth);
        for (const region of layout.regions) {
          expect(region.scrollWidth, `${width}px overflow in ${region.selector}`)
            .toBeLessThanOrEqual(region.clientWidth + 1);
        }
      }
    } finally {
      await browser.close();
    }
  });

  it("exposes a prompt final-state handle while a normal animation is pending", async () => {
    const { browser, page } = await openCascadeRendererPage(
      validatedRequest,
      validatedResult,
      { width: 1200, height: 900 },
      false,
    );

    try {
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(0);
      await page.evaluate(() => Reflect.get(window, "cascadeHandle").finish());
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(1);
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(1);
    } finally {
      await browser.close();
    }
  }, 15_000);

  it("keeps a twelve-layer animation below the 1.5 second bound", async () => {
    const result = structuredClone(validatedResult);
    result.outputs = Array.from({ length: 12 }, (_, index) => ({
      outputId: `output-${index + 1}`,
      kind: "agent-output",
      summary: `Bounded output ${index + 1}`,
      dependsOnSource: index === 0,
      parentOutputIds: index === 0 ? [] : [`output-${index}`],
      status: "retracted",
    }));
    result.outcome.retractedOutputIds = result.outputs.map(({ outputId }) => outputId);
    result.receipt.retractedOutputIds = [...result.outcome.retractedOutputIds];
    const { browser, page } = await openCascadeRendererPage(
      validatedRequest,
      result,
      { width: 1200, height: 900 },
      false,
    );

    try {
      const timing = await page.locator(".cascade-output--animated").evaluateAll(
        (nodes) => nodes.map((node) => {
          if (!(node instanceof HTMLElement)) throw new Error("Missing animated node");
          const style = getComputedStyle(node);
          return {
            delayMs: Number.parseFloat(node.style.getPropertyValue("--cascade-delay")),
            durationMs: Number.parseFloat(style.animationDuration) * 1_000,
          };
        }),
      );
      expect(timing).toHaveLength(12);
      expect(Math.max(...timing.map(({ delayMs }) => delayMs))).toBe(990);
      expect(Math.max(...timing.map(({ delayMs, durationMs }) =>
        delayMs + durationMs))).toBeLessThan(1_500);
      await page.evaluate(() => Reflect.get(window, "cascadeHandle").finish());
      expect(await page.evaluate(() => Reflect.get(window, "cascadeCompleteCount"))).toBe(1);
    } finally {
      await browser.close();
    }
  }, 15_000);
});

describe("EvidenceOps structured workflow draft", () => {
  it("turns the editable sample into the bounded request contract", () => {
    expect(createRequestFromDraft(structuredClone(SAMPLE_WORKFLOW))).toEqual({
      formatVersion: "evidenceops-request/v1",
      workflowName: "Customer renewal quote",
      sourceKey: "pricing-policy",
      originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
      correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
      downstreamOutputs: [
        {
          outputId: "renewal-email",
          kind: "customer-message",
          summary: "Quoted 15% discount",
        },
        {
          outputId: "account-note",
          kind: "crm-note",
          summary: "Recorded discounted total",
        },
        {
          outputId: "forecast-rollup",
          kind: "forecast",
          summary: "Included renewal value",
        },
      ],
    });
  });

  it("rejects duplicate IDs and equal source revisions", () => {
    const duplicate = structuredClone(SAMPLE_WORKFLOW);
    duplicate.outputs[1].outputId = duplicate.outputs[0].outputId;
    expect(() => createRequestFromDraft(duplicate)).toThrow(
      "output IDs must be unique",
    );

    const equal = structuredClone(SAMPLE_WORKFLOW);
    equal.correctedSource = equal.originalSource;
    expect(() => createRequestFromDraft(equal)).toThrow(
      "Corrected source must differ from the original source",
    );
  });

  it("accepts one through twelve outputs and rejects counts outside that range", () => {
    const single = structuredClone(SAMPLE_WORKFLOW);
    single.outputs = [single.outputs[0]];
    expect(createRequestFromDraft(single).downstreamOutputs).toHaveLength(1);

    const twelve = structuredClone(SAMPLE_WORKFLOW);
    twelve.outputs = Array.from({ length: 12 }, (_, index) => ({
      outputId: `output-${index + 1}`,
      kind: "agent-output",
      summary: `Bounded output ${index + 1}`,
    }));
    expect(createRequestFromDraft(twelve).downstreamOutputs).toHaveLength(12);

    const empty = structuredClone(SAMPLE_WORKFLOW);
    empty.outputs = [];
    expect(() => createRequestFromDraft(empty)).toThrow(
      "between 1 and 12 downstream outputs",
    );

    const thirteen = structuredClone(twelve);
    thirteen.outputs.push({
      outputId: "output-13",
      kind: "agent-output",
      summary: "Bounded output 13",
    });
    expect(() => createRequestFromDraft(thirteen)).toThrow(
      "between 1 and 12 downstream outputs",
    );
  });

  it("enforces the identifier alphabet and 128-character bound", () => {
    const bounded = structuredClone(SAMPLE_WORKFLOW);
    bounded.sourceKey = "s".repeat(128);
    bounded.outputs[0].outputId = "o".repeat(128);
    const boundedRequest = createRequestFromDraft(bounded);
    expect(boundedRequest.sourceKey).toBe("s".repeat(128));
    expect(boundedRequest.downstreamOutputs[0].outputId).toBe("o".repeat(128));

    const punctuation = structuredClone(SAMPLE_WORKFLOW);
    punctuation.sourceKey = "pricing:policy-v2";
    punctuation.outputs[0].outputId = "renewal:email-v2";
    const punctuationRequest = createRequestFromDraft(punctuation);
    expect(punctuationRequest.sourceKey).toBe("pricing:policy-v2");
    expect(punctuationRequest.downstreamOutputs[0]?.outputId).toBe(
      "renewal:email-v2",
    );

    for (const value of ["pricing policy", "pricing/policy", "pricing@policy"]) {
      const invalidSource = structuredClone(SAMPLE_WORKFLOW);
      invalidSource.sourceKey = value;
      expect(() => createRequestFromDraft(invalidSource)).toThrow(
        "Source key must be a valid identifier",
      );

      const invalidOutput = structuredClone(SAMPLE_WORKFLOW);
      invalidOutput.outputs[0].outputId = value;
      expect(() => createRequestFromDraft(invalidOutput)).toThrow(
        "Output ID 1 must be a valid identifier",
      );
    }

    const longSource = structuredClone(SAMPLE_WORKFLOW);
    longSource.sourceKey = "s".repeat(129);
    expect(() => createRequestFromDraft(longSource)).toThrow(
      "Source key must be 128 characters or fewer",
    );

    const longOutput = structuredClone(SAMPLE_WORKFLOW);
    longOutput.outputs[0].outputId = "o".repeat(129);
    expect(() => createRequestFromDraft(longOutput)).toThrow(
      "Output ID 1 must be 128 characters or fewer",
    );
  });

  it("enforces every bounded text length", () => {
    const longWorkflow = structuredClone(SAMPLE_WORKFLOW);
    longWorkflow.workflowName = "w".repeat(121);
    expect(() => createRequestFromDraft(longWorkflow)).toThrow(
      "Workflow name must be 120 characters or fewer",
    );

    for (const field of ["originalSource", "correctedSource"] as const) {
      const longSource = structuredClone(SAMPLE_WORKFLOW);
      longSource[field] = "s".repeat(10_001);
      expect(() => createRequestFromDraft(longSource)).toThrow(
        /source must be 10000 characters or fewer/i,
      );
    }

    const longKind = structuredClone(SAMPLE_WORKFLOW);
    longKind.outputs[0].kind = "k".repeat(81);
    expect(() => createRequestFromDraft(longKind)).toThrow(
      "Output kind 1 must be 80 characters or fewer",
    );

    const longSummary = structuredClone(SAMPLE_WORKFLOW);
    longSummary.outputs[0].summary = "s".repeat(501);
    expect(() => createRequestFromDraft(longSummary)).toThrow(
      "Output summary 1 must be 500 characters or fewer",
    );
  });

  it.each([
    ["workflow name", (draft) => { draft.workflowName = " \n "; }],
    ["source key", (draft) => { draft.sourceKey = " \n "; }],
    ["original source", (draft) => { draft.originalSource = " \n "; }],
    ["corrected source", (draft) => { draft.correctedSource = " \n "; }],
    ["output ID", (draft) => { draft.outputs[0].outputId = " \n "; }],
    ["output kind", (draft) => { draft.outputs[0].kind = " \n "; }],
    ["output summary", (draft) => { draft.outputs[0].summary = " \n "; }],
  ])("rejects a blank required %s after trimming", (_field, mutate) => {
    const draft = structuredClone(SAMPLE_WORKFLOW);
    mutate(draft);
    expect(() => createRequestFromDraft(draft)).toThrow(/required/i);
  });

  it("trims every returned string and detects duplicate IDs after trimming", () => {
    const draft = structuredClone(SAMPLE_WORKFLOW);
    draft.workflowName = "  Customer renewal quote  ";
    draft.sourceKey = "  pricing-policy  ";
    draft.originalSource = "  Original source  ";
    draft.correctedSource = "  Corrected source  ";
    draft.outputs = [{
      outputId: "  renewal-email  ",
      kind: "  customer-message  ",
      summary: "  Quoted 15% discount  ",
    }];

    expect(createRequestFromDraft(draft)).toEqual({
      formatVersion: "evidenceops-request/v1",
      workflowName: "Customer renewal quote",
      sourceKey: "pricing-policy",
      originalSource: "Original source",
      correctedSource: "Corrected source",
      downstreamOutputs: [{
        outputId: "renewal-email",
        kind: "customer-message",
        summary: "Quoted 15% discount",
      }],
    });

    const duplicate = structuredClone(SAMPLE_WORKFLOW);
    duplicate.outputs[1].outputId = "  renewal-email  ";
    expect(() => createRequestFromDraft(duplicate)).toThrow(
      "output IDs must be unique",
    );
  });

  it("moves output rows without mutating the source array", () => {
    const moved = moveOutput(SAMPLE_WORKFLOW.outputs, 2, -1);
    expect(moved.map(({ outputId }) => outputId)).toEqual([
      "renewal-email",
      "forecast-rollup",
      "account-note",
    ]);
    expect(SAMPLE_WORKFLOW.outputs[1].outputId).toBe("account-note");
    expect(moved).not.toBe(SAMPLE_WORKFLOW.outputs);
    expect(moved[0]).not.toBe(SAMPLE_WORKFLOW.outputs[0]);
  });

  it.each([
    [-1, 1],
    [3, -1],
    [0, -1],
    [2, 1],
    [1, 0],
    [1, 2],
  ])("handles an impossible move at index %i with direction %i fail-closed", (
    index,
    direction,
  ) => {
    const before = structuredClone(SAMPLE_WORKFLOW.outputs);
    const moved = moveOutput(SAMPLE_WORKFLOW.outputs, index, direction);
    expect(moved).toEqual(before);
    expect(moved).not.toBe(SAMPLE_WORKFLOW.outputs);
    expect(moved.every((row, rowIndex) => row !== SAMPLE_WORKFLOW.outputs[rowIndex]))
      .toBe(true);
    expect(SAMPLE_WORKFLOW.outputs).toEqual(before);
  });

  it("keeps focus on the moved output when it lands at either boundary", async () => {
    const { browser, page } = await openWorkflowEditorPage();
    const activeOutput = () => page.evaluate(() => {
      const active = document.activeElement;
      return {
        tagName: active?.tagName,
        field: active instanceof HTMLElement ? active.dataset.outputField : undefined,
        index: active instanceof HTMLElement ? active.dataset.outputIndex : undefined,
        value: active instanceof HTMLInputElement ? active.value : undefined,
      };
    });

    try {
      await page.locator(
        '[data-output-index="1"][data-output-action="up"]',
      ).click();
      expect(await activeOutput()).toEqual({
        tagName: "INPUT",
        field: "outputId",
        index: "0",
        value: "account-note",
      });

      await page.setContent(workflowEditorHarness(), { waitUntil: "load" });
      await page.waitForFunction(
        () => Reflect.get(window, "workflowEditorReady") === true,
      );
      await page.locator(
        '[data-output-index="1"][data-output-action="down"]',
      ).click();
      expect(await activeOutput()).toEqual({
        tagName: "INPUT",
        field: "outputId",
        index: "2",
        value: "account-note",
      });
    } finally {
      await browser.close();
    }
  });

  it("stacks rows before the editor container overflows at 901px", async () => {
    const { browser, page } = await openWorkflowEditorPage({
      width: 901,
      height: 900,
    });
    const layout = () => page.evaluate(() => {
      const outputRows = document.querySelector(".output-rows");
      const outputRow = document.querySelector(".output-row");
      const fields = document.querySelector(".output-row__fields");
      const actions = document.querySelector(".output-row__actions");
      if (!outputRows || !outputRow || !fields || !actions) {
        throw new Error("Workflow editor layout is missing");
      }
      return {
        document: {
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        },
        outputRows: {
          clientWidth: outputRows.clientWidth,
          scrollWidth: outputRows.scrollWidth,
        },
        outputRow: {
          clientWidth: outputRow.clientWidth,
          scrollWidth: outputRow.scrollWidth,
          columns: getComputedStyle(outputRow).gridTemplateColumns,
        },
        fields: {
          clientWidth: fields.clientWidth,
          scrollWidth: fields.scrollWidth,
          columns: getComputedStyle(fields).gridTemplateColumns,
        },
        actions: {
          clientWidth: actions.clientWidth,
          firstButtonWidth: actions.querySelector("button")?.getBoundingClientRect().width,
          columns: getComputedStyle(actions).gridTemplateColumns,
        },
        form: {
          clientWidth: document.getElementById("evidence-form")?.clientWidth,
          addButtonWidth: document.getElementById("add-output")?.getBoundingClientRect().width,
        },
      };
    });

    try {
      const intermediate = await layout();
      expect(intermediate.document.scrollWidth).toBeLessThanOrEqual(
        intermediate.document.clientWidth,
      );
      expect(intermediate.outputRows.scrollWidth).toBeLessThanOrEqual(
        intermediate.outputRows.clientWidth,
      );
      expect(intermediate.outputRow.scrollWidth).toBeLessThanOrEqual(
        intermediate.outputRow.clientWidth,
      );
      expect(intermediate.fields.scrollWidth).toBeLessThanOrEqual(
        intermediate.fields.clientWidth,
      );
      expect(intermediate.outputRow.columns.trim().split(/\s+/)).toHaveLength(1);
      expect(intermediate.fields.columns.trim().split(/\s+/)).toHaveLength(1);

      await page.setViewportSize({ width: 1440, height: 900 });
      const desktop = await layout();
      expect(desktop.outputRow.columns.trim().split(/\s+/)).toHaveLength(2);
      expect(desktop.fields.columns.trim().split(/\s+/)).toHaveLength(3);
      expect(desktop.actions.clientWidth).toBeLessThan(200);

      await page.setViewportSize({ width: 760, height: 900 });
      const compact = await layout();
      expect(compact.outputRow.columns.trim().split(/\s+/)).toHaveLength(1);
      expect(compact.fields.columns.trim().split(/\s+/)).toHaveLength(1);
      expect(compact.actions.columns.trim().split(/\s+/)).toHaveLength(1);
      expect(Math.abs(
        compact.actions.clientWidth - (compact.actions.firstButtonWidth ?? 0),
      )).toBeLessThanOrEqual(1);
      expect(Math.abs(
        (compact.form.clientWidth ?? 0) - (compact.form.addButtonWidth ?? 0),
      )).toBeLessThanOrEqual(1);
    } finally {
      await browser.close();
    }
  });

  it("creates fresh output rows with the bounded default kind", () => {
    const first = createDefaultOutput();
    const second = createDefaultOutput();
    expect(first).toEqual({ outputId: "", kind: "agent-output", summary: "" });
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
  });
});

describe("EvidenceOps guided controller render failures", () => {
  it.each([
    { failurePoint: "receipt-url" as const, expectedRevokeCount: 0 },
    { failurePoint: "cascade-render" as const, expectedRevokeCount: 1 },
  ])(
    "routes a current $failurePoint failure to the bounded recovery view",
    async ({ failurePoint, expectedRevokeCount }) => {
      const { browser, page } = await openControllerRenderFailurePage(failurePoint);
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      try {
        await page.locator("#run-live-sample").click();
        await page.waitForFunction(
          () => Reflect.get(window, "controllerRenderFailureTriggered") === true,
        );

        const surface = await page.evaluate(() => ({
          errorHidden: document.getElementById("error-view")?.hidden,
          runningHidden: document.getElementById("running-view")?.hidden,
          resultHidden: document.getElementById("result-view")?.hidden,
          message: document.getElementById("error-message")?.textContent,
          operation: document.getElementById("error-operation")?.textContent,
          announcement: document.getElementById("experience-announcement")?.textContent,
          focusedId: document.activeElement?.id,
          receiptHref: document.getElementById("download-receipt")?.getAttribute("href"),
          receiptDownload: document
            .getElementById("download-receipt")
            ?.getAttribute("download"),
          revokeCount: Reflect.get(window, "receiptRevokeCount"),
          pageText: document.body.innerText,
        }));

        expect(surface).toMatchObject({
          errorHidden: false,
          runningHidden: true,
          resultHidden: true,
          message: "The evidence check could not be completed.",
          operation: "Operation: operation-browser-1",
          announcement: "Evidence check failed. Recovery choices are available.",
          focusedId: "error-title",
          receiptHref: null,
          receiptDownload: null,
          revokeCount: expectedRevokeCount,
        });
        expect(surface.pageText).not.toMatch(
          /private receipt URL failure|private cascade render failure/i,
        );
        expect(pageErrors.join("\n")).not.toMatch(
          /private receipt URL failure|private cascade render failure/i,
        );
        expect(pageErrors).toEqual([]);
      } finally {
        await browser.close();
      }
    },
  );
});

describe("EvidenceOps guided controller milestone copy", () => {
  it.each([
    {
      mode: "vertex-ai" as const,
      mapperCopy: "Gemini mapping completed",
      configuredCopy: "Vertex AI configured",
      completedCopy: "Vertex AI completed",
    },
    {
      mode: "fixture" as const,
      mapperCopy: "Fixture mapping completed",
      configuredCopy: "Fixture configured",
      completedCopy: "Local fixture · deterministic",
    },
  ])(
    "renders truthful completed stages for a $mode run",
    async ({ mode, mapperCopy, configuredCopy, completedCopy }) => {
      const { browser, page } = await openControllerMilestonePage(mode);
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));

      const releaseEvent = async () => {
        const released = await page.evaluate(() => {
          const release = Reflect.get(window, "releaseControllerEvent");
          return typeof release === "function" && release();
        });
        expect(released).toBe(true);
      };
      const expectCompletedStage = async (id: string, copy: string) => {
        await page.waitForFunction(
          (stageId) => document.getElementById(stageId)?.dataset.state === "complete",
          id,
        );
        expect(
          await page.locator(`#${id} .running-stage__status`).textContent(),
        ).toBe(copy);
      };

      try {
        expect(await page.locator("#runtime-label").textContent()).toBe(
          configuredCopy,
        );
        await page.locator("#run-live-sample").click();
        await page.waitForFunction(
          () => Reflect.get(window, "controllerStreamReady") === true,
        );

        await releaseEvent();
        await expectCompletedStage("stage-request", "Request accepted");

        await releaseEvent();
        await expectCompletedStage("stage-mapper", mapperCopy);
        expect(await page.locator("#experience-announcement").textContent()).toBe(
          `${mapperCopy}.`,
        );

        await releaseEvent();
        await expectCompletedStage("stage-validation", "Graph validation completed");
        expect(await page.locator("#experience-announcement").textContent()).toBe(
          "Graph validation completed.",
        );

        await releaseEvent();
        await expectCompletedStage("stage-revision", "Source revision applied");
        expect(await page.locator("#experience-announcement").textContent()).toBe(
          "Source revision applied.",
        );
        expect(await page.locator("#running-view").getAttribute("hidden")).toBeNull();

        await releaseEvent();
        await page.waitForFunction(() => {
          const running = document.getElementById("running-view");
          const result = document.getElementById("result-view");
          return running?.hidden === true && result?.hidden === false;
        });
        expect(await page.locator("#runtime-label").textContent()).toBe(
          completedCopy,
        );
        expect(pageErrors).toEqual([]);
      } finally {
        await browser.close();
      }
    },
  );
});

describe("EvidenceOps preflight recovery controller", () => {
  const unavailableRuntime = {
    configured: false,
    liveCallVerified: false,
    fixtureAvailable: true,
    privateProviderDetail: "private health detail must stay bounded",
  };
  const configuredRuntime = {
    configured: true,
    liveCallVerified: false,
    fixtureAvailable: true,
    provider: "google-vertex-ai",
    mode: "vertex-ai",
    model: "gemini-2.5-flash",
  };

  it("requires an explicit action and retries health from the keyboard", async () => {
    const { browser, page } = await openControllerPreflightRecoveryPage();
    try {
      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(0, runtime);
      }, unavailableRuntime);
      await page.locator("#error-view").waitFor({ state: "visible" });

      const initial = await page.evaluate(() => ({
        apiRequestCount: Reflect.get(window, "controllerApiRequests").length,
        retryDisabled: document.getElementById("retry-live")?.disabled,
        fixtureHidden: document.getElementById("run-fixture-after-error")?.hidden,
        fixtureDisabled: document.getElementById("run-fixture-after-error")?.disabled,
        message: document.getElementById("error-message")?.textContent,
        focusedId: document.activeElement?.id,
        pageText: document.body.innerText,
      }));
      expect(initial).toMatchObject({
        apiRequestCount: 0,
        retryDisabled: false,
        fixtureHidden: false,
        fixtureDisabled: false,
        message: "The live EvidenceOps service is unavailable.",
        focusedId: "error-title",
      });
      expect(initial.pageText).not.toMatch(/private health detail/i);

      await page.evaluate(() => {
        document.getElementById("access-token").value =
          "private preflight token must be cleared";
      });
      const retry = page.locator("#retry-live");
      await retry.focus();
      expect(await page.evaluate(() => document.activeElement?.id)).toBe("retry-live");
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () => Reflect.get(window, "controllerHealthRequests").length === 2,
      );
      expect(await page.locator("#access-token").inputValue()).toBe("");
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerApiRequests").length,
      )).toBe(0);

      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(1, runtime);
      }, configuredRuntime);
      await page.waitForFunction(() => {
        const run = document.getElementById("run-live-sample");
        return document.getElementById("runtime-label")?.textContent ===
          "Vertex AI configured" && run?.disabled === false;
      });
      expect(await page.evaluate(() => document.activeElement?.id)).toBe(
        "run-live-sample",
      );
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerApiRequests").length,
      )).toBe(0);
    } finally {
      await browser.close();
    }
  });

  it("runs the committed sample only after explicit fixture keyboard activation", async () => {
    const { browser, page } = await openControllerPreflightRecoveryPage();
    try {
      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(0, runtime);
      }, unavailableRuntime);
      await page.locator("#error-view").waitFor({ state: "visible" });
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerApiRequests").length,
      )).toBe(0);

      const fixture = page.locator("#run-fixture-after-error");
      await fixture.focus();
      expect(await page.evaluate(() => document.activeElement?.id)).toBe(
        "run-fixture-after-error",
      );
      await page.keyboard.press("Space");
      await page.waitForFunction(
        () => Reflect.get(window, "controllerApiRequests").length === 1,
      );
      await page.locator("#result-view").waitFor({ state: "visible" });

      const submission = await page.evaluate(() => ({
        request: Reflect.get(window, "controllerApiRequests")[0],
        runtime: document.getElementById("runtime-label")?.textContent,
        mapper: document.getElementById("mapper-name")?.textContent,
        operationLog: document.getElementById("operation-log")?.textContent,
      }));
      expect(submission.request).toMatchObject({
        path: "/api/evidenceops/fixture",
        method: "POST",
      });
      expect(submission.request.headers.authorization).toBeUndefined();
      expect(JSON.parse(submission.request.body)).toEqual(
        createRequestFromDraft(structuredClone(SAMPLE_WORKFLOW)),
      );
      expect(submission.runtime).toBe("Local fixture · deterministic");
      expect(submission.mapper).toBe("Explicit local fixture mapper");
      expect(submission.operationLog).toContain('"mode": "fixture"');

      const runAnother = page.locator("#run-another");
      await runAnother.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(
        () => Reflect.get(window, "controllerHealthRequests").length === 2,
      );
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerApiRequests").length,
      )).toBe(1);
      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(1, runtime);
      }, unavailableRuntime);
      await page.locator("#error-view").waitFor({ state: "visible" });
      expect(await page.locator("#retry-live").isEnabled()).toBe(true);
      expect(await fixture.isEnabled()).toBe(true);
    } finally {
      await browser.close();
    }
  });

  it("aborts overlapping health retries and ignores their stale responses", async () => {
    const { browser, page } = await openControllerPreflightRecoveryPage();
    try {
      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(0, runtime);
      }, unavailableRuntime);
      await page.locator("#error-view").waitFor({ state: "visible" });

      await page.locator("#retry-live").click();
      await page.waitForFunction(
        () => Reflect.get(window, "controllerHealthRequests").length === 2,
      );
      await page.evaluate(() => {
        document.getElementById("retry-live")?.dispatchEvent(new MouseEvent("click"));
      });
      await page.waitForFunction(
        () => Reflect.get(window, "controllerHealthRequests").length === 3,
      );
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerHealthRequests")[1].signal.aborted,
      )).toBe(true);

      await page.evaluate((runtime) => {
        Reflect.get(window, "resolveControllerHealth")(2, runtime);
      }, configuredRuntime);
      await page.waitForFunction(
        () => document.getElementById("runtime-label")?.textContent ===
          "Vertex AI configured",
      );
      await page.evaluate(async (runtime) => {
        Reflect.get(window, "resolveControllerHealth")(1, runtime);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }, unavailableRuntime);

      expect(await page.evaluate(() => ({
        runtime: document.getElementById("runtime-label")?.textContent,
        readyHidden: document.getElementById("ready-view")?.hidden,
        errorHidden: document.getElementById("error-view")?.hidden,
        apiRequestCount: Reflect.get(window, "controllerApiRequests").length,
      }))).toEqual({
        runtime: "Vertex AI configured",
        readyHidden: false,
        errorHidden: true,
        apiRequestCount: 0,
      });
    } finally {
      await browser.close();
    }
  });

  it("bounds health inspection errors and aborts the active check on unload", async () => {
    const { browser, page } = await openControllerPreflightRecoveryPage();
    try {
      await page.evaluate(() => {
        Reflect.get(window, "rejectControllerHealth")(
          0,
          "private health exception and credential detail",
        );
      });
      await page.locator("#error-view").waitFor({ state: "visible" });
      const failure = await page.evaluate(() => ({
        message: document.getElementById("error-message")?.textContent,
        operation: document.getElementById("error-operation")?.textContent,
        pageText: document.body.innerText,
        apiRequestCount: Reflect.get(window, "controllerApiRequests").length,
      }));
      expect(failure).toMatchObject({
        message: "The live EvidenceOps service is unavailable.",
        operation: "Operation: not available",
        apiRequestCount: 0,
      });
      expect(failure.pageText).not.toMatch(/private|credential|exception/i);

      await page.locator("#retry-live").click();
      await page.waitForFunction(
        () => Reflect.get(window, "controllerHealthRequests").length === 2,
      );
      await page.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
      expect(await page.evaluate(
        () => Reflect.get(window, "controllerHealthRequests")[1].signal.aborted,
      )).toBe(true);
    } finally {
      await browser.close();
    }
  });
});

describe("EvidenceOps guided experience state", () => {
  it("creates the exact checking state", () => {
    const state = createExperienceState();

    expect(state).toEqual({
      view: "checking",
      mode: null,
      runtime: null,
      operationId: null,
      completedStages: [],
      result: null,
      error: null,
    });
    expect(Object.isFrozen(state)).toBe(true);
    expect(Object.isFrozen(state.completedStages)).toBe(true);
  });

  it("permits only the approved guided transitions", () => {
    const checking = createExperienceState();
    const ready = transitionExperience(checking, {
      type: "HEALTH_READY",
      runtime: { mode: "vertex-ai", model: "gemini-2.5-flash" },
    });
    const running = transitionExperience(ready, {
      type: "RUN_STARTED",
      mode: "vertex-ai",
    });
    expect(running).toMatchObject({ view: "running", mode: "vertex-ai" });
    expect(() =>
      transitionExperience(checking, { type: "RUN_COMPLETED", result: {} }),
    ).toThrow("illegal EvidenceOps transition");
  });

  it("models fresh and overlapping health inspections explicitly", () => {
    const checking = createExperienceState();
    const unavailable = transitionExperience(checking, {
      type: "HEALTH_UNAVAILABLE",
      error: new Error("bounded health failure"),
    });
    const retrying = transitionExperience(unavailable, {
      type: "HEALTH_CHECK_STARTED",
    });
    const overlapping = transitionExperience(retrying, {
      type: "HEALTH_CHECK_STARTED",
    });

    expect(unavailable.view).toBe("error");
    expect(retrying).toMatchObject({
      view: "checking",
      operationId: null,
      completedStages: [],
      result: null,
      error: null,
    });
    expect(overlapping).toEqual(retrying);
    expect(overlapping).not.toBe(retrying);
  });

  it("tracks milestones without mutating prior state or input arrays", () => {
    const ready = transitionExperience(createExperienceState(), {
      type: "HEALTH_READY",
      runtime: { mode: "vertex-ai", model: "gemini-2.5-flash" },
    });
    const running = transitionExperience(ready, {
      type: "RUN_STARTED",
      mode: "fixture",
    });
    const originalStages = running.completedStages;
    const afterAccepted = transitionExperience(running, {
      type: "MILESTONE_RECEIVED",
      event: successfulEvents[0],
    });
    const afterMapper = transitionExperience(afterAccepted, {
      type: "MILESTONE_RECEIVED",
      event: successfulEvents[1],
    });

    expect(running.mode).toBe("fixture");
    expect(originalStages).toEqual([]);
    expect(afterAccepted.completedStages).toEqual(["request.accepted"]);
    expect(afterMapper).toMatchObject({
      view: "running",
      mode: "fixture",
      operationId: "operation-browser-1",
      completedStages: ["request.accepted", "mapper.completed"],
    });
    expect(afterMapper).not.toBe(afterAccepted);
    expect(afterMapper.completedStages).not.toBe(afterAccepted.completedStages);
    expect(Object.isFrozen(afterMapper)).toBe(true);
    expect(Object.isFrozen(afterMapper.completedStages)).toBe(true);
  });

  it("moves through cascade and reset while preserving the explicit mode", () => {
    const ready = transitionExperience(createExperienceState(), {
      type: "HEALTH_READY",
      runtime: { mode: "vertex-ai", model: "gemini-2.5-flash" },
    });
    const running = transitionExperience(ready, {
      type: "RUN_STARTED",
      mode: "fixture",
    });
    const cascade = transitionExperience(running, {
      type: "RUN_COMPLETED",
      result: successfulEvents[4].result,
    });
    const complete = transitionExperience(cascade, {
      type: "CASCADE_FINISHED",
    });
    const reset = transitionExperience(complete, { type: "RESET_READY" });

    expect(cascade).toMatchObject({
      view: "cascade",
      mode: "fixture",
      result: successfulEvents[4].result,
    });
    expect(complete.view).toBe("complete");
    expect(reset).toMatchObject({
      view: "ready",
      mode: "fixture",
      operationId: null,
      completedStages: [],
      result: null,
      error: null,
    });
  });

  it("keeps a failed live run in live mode and supports explicit recovery paths", () => {
    const ready = transitionExperience(createExperienceState(), {
      type: "HEALTH_READY",
      runtime: { mode: "vertex-ai", model: "gemini-2.5-flash" },
    });
    const running = transitionExperience(ready, {
      type: "RUN_STARTED",
      mode: "vertex-ai",
    });
    const failure = new Error("bounded failure");
    const failed = transitionExperience(running, {
      type: "RUN_FAILED",
      error: failure,
    });
    const editing = transitionExperience(failed, { type: "OPEN_EDITOR" });
    const fixtureRun = transitionExperience(editing, {
      type: "RUN_STARTED",
      mode: "fixture",
    });

    expect(failed).toMatchObject({
      view: "error",
      mode: "vertex-ai",
      error: failure,
    });
    expect(editing.view).toBe("editing");
    expect(fixtureRun).toMatchObject({ view: "running", mode: "fixture" });
  });

  it("rejects unknown actions with the current view and action type", () => {
    expect(() =>
      transitionExperience(createExperienceState(), { type: "SURPRISE" }),
    ).toThrow(/checking.*SURPRISE/);
  });
});

describe("EvidenceOps browser protocol client", () => {
  it("parses NDJSON across arbitrary byte chunks", async () => {
    const lines = successfulEvents.map((event) => JSON.stringify(event)).join("\n") + "\n";
    const chunks = [lines.slice(0, 17), lines.slice(17, 83), lines.slice(83)];
    const response = new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
          controller.close();
        },
      }),
      { headers: { "Content-Type": "application/x-ndjson" } },
    );
    const observed: unknown[] = [];
    const result = await consumeEvidenceOpsStream(response, (event) => observed.push(event));
    expect(observed).toEqual(successfulEvents);
    expect(result.formatVersion).toBe("evidenceops-result/v1");
  });

  it("rejects a terminal result missing a required section", async () => {
    const events = cloneSuccessfulEvents();
    const result = events[4]!.result as Record<string, unknown>;
    delete result.receipt;

    await expect(consumeEvidenceOpsStream(ndjsonResponse(events))).rejects.toThrow(
      /result schema/i,
    );
  });

  it("rejects unexpected terminal result fields without echoing them", async () => {
    const events = cloneSuccessfulEvents();
    const result = events[4]!.result as Record<string, unknown>;
    result.unexpectedPrivateSource = "private source fragment";

    const error = await consumeEvidenceOpsStream(ndjsonResponse(events)).catch(
      (caught) => caught,
    );
    expect(error).toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).toMatch(/result schema/i);
    expect(error.message).not.toMatch(/private|source fragment/i);
  });

  it("preserves a bounded AbortError from the NDJSON reader", async () => {
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(privateAbortError());
        },
      }),
      { headers: { "Content-Type": "application/x-ndjson" } },
    );

    const error = await consumeEvidenceOpsStream(response).catch((caught) => caught);
    expect(error.name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).not.toMatch(/private|reason/i);
  });

  it("rejects a skipped sequence", async () => {
    const events = cloneSuccessfulEvents();
    events[1]!.sequence = 3;

    await expect(consumeEvidenceOpsStream(ndjsonResponse(events))).rejects.toThrow(
      /sequence/i,
    );
  });

  it("rejects an operation ID change", async () => {
    const events = cloneSuccessfulEvents();
    events[2]!.operationId = "operation-browser-2";

    await expect(consumeEvidenceOpsStream(ndjsonResponse(events))).rejects.toThrow(
      /operation/i,
    );
  });

  it("rejects an illegal event order", async () => {
    const events = cloneSuccessfulEvents();
    events[1]!.type = "graph.validated";
    delete events[1]!.mapper;
    events[1]!.outputCount = 3;
    events[1]!.edgeCount = 3;

    await expect(consumeEvidenceOpsStream(ndjsonResponse(events))).rejects.toThrow(
      /order/i,
    );
  });

  it("rejects a duplicate terminal event", async () => {
    const events = cloneSuccessfulEvents();
    events.push({ ...events[4]!, sequence: 6 });

    await expect(consumeEvidenceOpsStream(ndjsonResponse(events))).rejects.toThrow(
      /terminal/i,
    );
  });

  it("rejects a stream without a terminal event", async () => {
    await expect(
      consumeEvidenceOpsStream(ndjsonResponse(successfulEvents.slice(0, -1))),
    ).rejects.toThrow(/terminal/i);
  });

  it("rejects a non-NDJSON success response", async () => {
    const response = new Response('{"formatVersion":"evidenceops-result/v1"}', {
      headers: { "Content-Type": "application/json" },
    });

    await expect(consumeEvidenceOpsStream(response)).rejects.toThrow(
      EvidenceOpsProtocolError,
    );
    await expect(
      consumeEvidenceOpsStream(
        new Response("plain text", { headers: { "Content-Type": "text/plain" } }),
      ),
    ).rejects.toThrow(/response type/i);
  });

  it("surfaces only bounded pre-stream JSON error information", async () => {
    const response = new Response(
      JSON.stringify({
        error: "evidenceops_rejected",
        message: "private source fragment must not echo",
        stack: "private stack must not echo",
      }),
      {
        status: 422,
        headers: { "Content-Type": "application/json" },
      },
    );

    const error = await consumeEvidenceOpsStream(response).catch((caught) => caught);
    expect(error).toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error).toMatchObject({
      status: 422,
      error: "evidenceops_rejected",
      errorCode: "evidenceops_rejected",
    });
    expect(error.message).toMatch(/422.*evidenceops_rejected/i);
    expect(error.message).not.toMatch(/private|stack|source fragment/i);
  });

  it("preserves a bounded AbortError while reading a pre-stream JSON body", async () => {
    const response = new Response(
      new ReadableStream({
        start(controller) {
          controller.error(privateAbortError());
        },
      }),
      {
        status: 422,
        headers: { "Content-Type": "application/json" },
      },
    );

    const error = await consumeEvidenceOpsStream(response).catch((caught) => caught);
    expect(error.name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).not.toMatch(/private|reason/i);
  });

  it("rejects malformed JSON and an incomplete final line without echoing it", async () => {
    const validPrefix = `${JSON.stringify(successfulEvents[0])}\n`;
    const privateFragment = '{"formatVersion":"private source fragment"';
    const response = new Response(`${validPrefix}${privateFragment}`, {
      headers: { "Content-Type": "application/x-ndjson" },
    });

    const error = await consumeEvidenceOpsStream(response).catch((caught) => caught);
    expect(error).toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).toMatch(/malformed/i);
    expect(error.message).not.toContain("private source fragment");
  });

  it("rejects an overlong unterminated event line", async () => {
    const response = new Response("x".repeat(1_100_000), {
      headers: { "Content-Type": "application/x-ndjson" },
    });

    await expect(consumeEvidenceOpsStream(response)).rejects.toThrow(/large/i);
  });

  it("converts run.failed into a typed, bounded protocol error", async () => {
    const observed: unknown[] = [];
    const error = await consumeEvidenceOpsStream(
      ndjsonResponse(failedEvents),
      (event) => observed.push(event),
    ).catch((caught) => caught);

    expect(observed).toEqual(failedEvents);
    expect(error).toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error).toMatchObject({
      operationId: "operation-browser-1",
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
      },
    });
  });

  it.each([
    { mode: "vertex-ai", path: "/api/evidenceops", token: "secret-token" },
    { mode: "fixture", path: "/api/evidenceops/fixture", token: "" },
  ])("routes $mode explicitly and sends the NDJSON contract", async ({
    mode,
    path,
    token,
  }) => {
    const fetchMock = vi.fn(async () => ndjsonResponse(successfulEvents));
    vi.stubGlobal("fetch", fetchMock);
    const request = { formatVersion: "evidenceops-request/v1", workflowName: "Renewal" };
    const controller = new AbortController();
    const observed: unknown[] = [];

    const result = await runEvidenceOpsRequest({
      request,
      mode,
      token,
      signal: controller.signal,
      onEvent: (event: unknown) => observed.push(event),
    });

    expect(result).toEqual(successfulEvents[4].result);
    expect(observed).toEqual(successfulEvents);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [calledPath, init] = fetchMock.mock.calls[0]!;
    const headers = new Headers(init?.headers);
    expect(calledPath).toBe(path);
    expect(init).toMatchObject({
      method: "POST",
      body: JSON.stringify(request),
      signal: controller.signal,
    });
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Accept")).toBe("application/x-ndjson");
    expect(headers.get("Authorization")).toBe(
      token ? `Bearer ${token}` : null,
    );
  });

  it("does not add authorization for a whitespace-only token", async () => {
    const fetchMock = vi.fn(async (_path: unknown, init?: RequestInit) => {
      expect(new Headers(init?.headers).has("Authorization")).toBe(false);
      return ndjsonResponse(successfulEvents);
    });
    vi.stubGlobal("fetch", fetchMock);

    await runEvidenceOpsRequest({
      request: { formatVersion: "evidenceops-request/v1" },
      mode: "vertex-ai",
      token: "   ",
    });
  });

  it("rejects unsupported modes before making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runEvidenceOpsRequest({ request: {}, mode: "automatic" }),
    ).rejects.toThrow(/unsupported.*mode/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never retries a failed live stream against the fixture endpoint", async () => {
    const fetchMock = vi.fn(async () => ndjsonResponse(failedEvents));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runEvidenceOpsRequest({
        request: { formatVersion: "evidenceops-request/v1" },
        mode: "vertex-ai",
      }),
    ).rejects.toMatchObject({ reasonCode: "MAPPER_UNAVAILABLE" });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/evidenceops");
  });

  it("preserves a bounded AbortError from the request fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw privateAbortError();
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await runEvidenceOpsRequest({
      request: { formatVersion: "evidenceops-request/v1" },
      mode: "vertex-ai",
    }).catch((caught) => caught);
    expect(error.name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).not.toMatch(/private|reason/i);
  });

  it("returns only validated, safe EvidenceOps runtime metadata", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      status: "ok",
      evidenceOps: {
        configured: true,
        liveCallVerified: false,
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
        fixtureAvailable: true,
        deployment: { revision: "matchflight-00007", region: "us-central1" },
        privateProviderDetail: "must not cross the browser boundary",
      },
      reportFingerprint: "unrelated-health-field",
    }), {
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    const runtime = await inspectEvidenceOpsRuntime({ signal: controller.signal });

    expect(runtime).toEqual({
      configured: true,
      liveCallVerified: false,
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
      fixtureAvailable: true,
      deployment: { revision: "matchflight-00007", region: "us-central1" },
    });
    expect(fetchMock).toHaveBeenCalledWith("/health", expect.objectContaining({
      signal: controller.signal,
    }));
  });

  it("preserves a bounded AbortError from the health fetch", async () => {
    const fetchMock = vi.fn(async () => {
      throw privateAbortError();
    });
    vi.stubGlobal("fetch", fetchMock);

    const error = await inspectEvidenceOpsRuntime().catch((caught) => caught);
    expect(error.name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).not.toMatch(/private|reason/i);
  });

  it("rejects malformed runtime metadata with bounded information", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({
      evidenceOps: {
        configured: true,
        mode: "private-provider-mode",
        model: "private credential material",
      },
    }), {
      headers: { "Content-Type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    const error = await inspectEvidenceOpsRuntime().catch((caught) => caught);
    expect(error).toBeInstanceOf(EvidenceOpsProtocolError);
    expect(error.message).toMatch(/runtime metadata/i);
    expect(error.message).not.toMatch(/private|credential/i);
  });
});
