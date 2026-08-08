import { expect, test, type Page } from "@playwright/test";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { normalizeEvidenceOpsBaseUrl } from "../../playwright.evidenceops.config.js";
import type {
  EvidenceOpsRequest,
  EvidenceOpsResult,
} from "../../src/evidence-ops-contracts.js";
import { createEvidenceOpsEventFactory } from "../../src/evidence-ops-events.js";

const occurredAt = "2026-07-22T12:00:00.000Z";
const digest = (character: string) => character.repeat(64);
const remoteEvidenceOpsServiceRoot =
  process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL?.trim() || null;

function requireRemoteEvidenceOpsToken() {
  const token = process.env.MATCHFLIGHT_EVIDENCEOPS_TOKEN?.trim();
  if (!token) {
    throw new Error("MATCHFLIGHT_EVIDENCEOPS_TOKEN is required.");
  }
  return token;
}

const sampleRequest = {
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
} satisfies EvidenceOpsRequest;

function resultFor(
  mode: "vertex-ai" | "fixture",
  request: EvidenceOpsRequest = sampleRequest,
): EvidenceOpsResult {
  const retractedOutputIds = request.downstreamOutputs.map(({ outputId }) => outputId);
  const provider = mode === "vertex-ai" ? "google-vertex-ai" : "local-fixture";
  const model = mode === "vertex-ai" ? "gemini-2.5-flash" : "deterministic-sample-v1";

  return {
    formatVersion: "evidenceops-result/v1",
    runId: mode === "vertex-ai" ? "browser-live-run-0001" : "browser-fixture-run-0001",
    executedAt: occurredAt,
    workflowName: request.workflowName,
    sourceKey: request.sourceKey,
    mapper: {
      provider,
      mode,
      model,
      ...(mode === "vertex-ai"
        ? {
            resolvedModelVersion: "gemini-2.5-flash-001",
            usage: {
              promptTokenCount: 128,
              candidatesTokenCount: 64,
              totalTokenCount: 192,
            },
          }
        : {}),
    },
    mapSummary: "Validated renewal correction cascade.",
    revisions: {
      original: {
        revision: 1,
        sourceIdentity: `${request.sourceKey}:1`,
        semanticDigest: digest("a"),
      },
      corrected: {
        revision: 2,
        sourceIdentity: `${request.sourceKey}:2`,
        semanticDigest: digest("b"),
      },
    },
    outputs: request.downstreamOutputs.map((output, index) => ({
      ...output,
      dependsOnSource: index === 0,
      parentOutputIds: index === 0
        ? []
        : [request.downstreamOutputs[index - 1]!.outputId],
      status: "retracted" as const,
    })),
    outcome: {
      decision: "RETRACT_DEPENDENTS",
      reason: "SOURCE_SEMANTIC_SUPERSEDED",
      retractedOutputIds,
    },
    receipt: {
      receiptId: digest(mode === "vertex-ai" ? "c" : "d"),
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["SOURCE_SEMANTIC_SUPERSEDED"],
      sourceIdentity: `${request.sourceKey}:2`,
      supersedesSourceIdentity: `${request.sourceKey}:1`,
      retractedOutputIds,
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
  };
}

function completedEvents(
  mode: "vertex-ai" | "fixture",
  request: EvidenceOpsRequest = sampleRequest,
) {
  const result = resultFor(mode, request);
  const next = createEvidenceOpsEventFactory({
    operationId: mode === "vertex-ai" ? "browser-live-operation" : "browser-fixture-operation",
    now: () => new Date(occurredAt),
  });
  const events = [
    next({
      type: "request.accepted",
      candidateOutputCount: request.downstreamOutputs.length,
    }),
    next({
      type: "mapper.completed",
      mapper: result.mapper,
    }),
    next({
      type: "graph.validated",
      outputCount: request.downstreamOutputs.length,
      edgeCount: request.downstreamOutputs.length,
    }),
    next({
      type: "revision.applied",
      retractedOutputCount: request.downstreamOutputs.length,
    }),
    next({ type: "run.completed", result }),
  ];
  return events.map((event) => JSON.stringify(event));
}

function failedEvents(request: EvidenceOpsRequest = sampleRequest) {
  const next = createEvidenceOpsEventFactory({
    operationId: "browser-live-failure",
    now: () => new Date(occurredAt),
  });
  return [
    next({
      type: "request.accepted",
      candidateOutputCount: request.downstreamOutputs.length,
    }),
    next({
      type: "run.failed",
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
      },
    }),
  ].map((event) => JSON.stringify(event));
}

type MockRequest = {
  method: string;
  path: string;
  rawBody: string;
  parsedBody: EvidenceOpsRequest;
  headers: {
    accept: string | null;
    contentType: string | null;
    authorization: string | null;
  };
};

type MockRuntime = {
  origin: string;
  requests: MockRequest[];
  close: () => Promise<void>;
};

async function readRequestBody(request: IncomingMessage) {
  let body = "";
  for await (const chunk of request) body += chunk.toString();
  return body;
}

async function writeNdjson(
  response: ServerResponse,
  events: string[],
  intervalMs: number,
) {
  response.writeHead(200, {
    "Content-Type": "application/x-ndjson",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  for (const [index, event] of events.entries()) {
    response.write(`${event}\n`);
    if (intervalMs > 0 && index < events.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
  }
  response.end();
}

async function startMockRuntime({
  fixtureAvailable = true,
  liveFailure = false,
  intervalMs = 0,
} = {}): Promise<MockRuntime> {
  const requests: MockRequest[] = [];
  const server = createServer(async (request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    if (request.method === "GET" && path === "/health") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify({
        evidenceOps: {
          configured: true,
          liveCallVerified: false,
          provider: "google-vertex-ai",
          mode: "vertex-ai",
          model: "gemini-2.5-flash",
          fixtureAvailable,
          deployment: {
            revision: "matchflight-evidenceops-browser-test",
            region: "us-central1",
          },
        },
      }));
      return;
    }

    const rawBody = await readRequestBody(request);
    const parsedBody = JSON.parse(rawBody) as EvidenceOpsRequest;
    requests.push({
      method: request.method ?? "",
      path,
      rawBody,
      parsedBody,
      headers: {
        accept: request.headers.accept ?? null,
        contentType: request.headers["content-type"] ?? null,
        authorization: request.headers.authorization ?? null,
      },
    });
    if (request.method === "POST" && path === "/api/evidenceops") {
      await writeNdjson(
        response,
        liveFailure
          ? failedEvents(parsedBody)
          : completedEvents("vertex-ai", parsedBody),
        intervalMs,
      );
      return;
    }
    if (request.method === "POST" && path === "/api/evidenceops/fixture") {
      await writeNdjson(response, completedEvents("fixture", parsedBody), intervalMs);
      return;
    }
    response.writeHead(404, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ error: "not_found" }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${address.port}`,
    requests,
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

async function routeRuntime(page: Page, runtime: MockRuntime) {
  await page.route(/\/health$/, (route) =>
    route.continue({ url: `${runtime.origin}/health` }),
  );
  await page.route(/\/api\/evidenceops$/, (route) =>
    route.continue({ url: `${runtime.origin}/api/evidenceops` }),
  );
  await page.route(/\/api\/evidenceops\/fixture$/, (route) =>
    route.continue({ url: `${runtime.origin}/api/evidenceops/fixture` }),
  );
}

function expectExactSubmission({
  submission,
  path,
  request,
  authorization = null,
  forbiddenBodyText = [],
}: {
  submission: MockRequest;
  path: "/api/evidenceops" | "/api/evidenceops/fixture";
  request: EvidenceOpsRequest;
  authorization?: string | null;
  forbiddenBodyText?: string[];
}) {
  expect(submission.method).toBe("POST");
  expect(submission.path).toBe(path);
  expect(submission.parsedBody).toEqual(request);
  expect(submission.rawBody).toBe(JSON.stringify(request));
  expect(submission.headers).toEqual({
    accept: "application/x-ndjson",
    contentType: "application/json",
    authorization,
  });
  for (const text of forbiddenBodyText) {
    expect(submission.rawBody).not.toContain(text);
  }
}

async function expectWithinViewportWidth(page: Page, selector: string) {
  const bounds = await page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      viewportWidth: document.documentElement.clientWidth,
      documentWidth: document.documentElement.scrollWidth,
      elementScrollWidth: element.scrollWidth,
      elementClientWidth: element.clientWidth,
    };
  });
  expect(bounds.left, selector).toBeGreaterThanOrEqual(-1);
  expect(bounds.right, selector).toBeLessThanOrEqual(bounds.viewportWidth + 1);
  expect(bounds.documentWidth, selector).toBe(bounds.viewportWidth);
  expect(bounds.elementScrollWidth, selector).toBeLessThanOrEqual(
    bounds.elementClientWidth + 1,
  );
}

async function visibleTextContrastFailures(page: Page, selectors: string[]) {
  return page.evaluate((targets) => {
    type Color = [number, number, number, number];
    function color(value: string): Color {
      const channels = value.match(/[\d.]+/g)?.map(Number) ?? [];
      return [
        channels[0] ?? 0,
        channels[1] ?? 0,
        channels[2] ?? 0,
        channels[3] ?? 1,
      ];
    }
    function luminance(rgb: Color) {
      const values = rgb.map((value) => {
        const channel = value / 255;
        return channel <= 0.04045
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2];
    }
    function over(top: Color, bottom: Color): Color {
      const alpha = top[3] + bottom[3] * (1 - top[3]);
      if (alpha === 0) return [0, 0, 0, 0];
      return [
        (top[0] * top[3] + bottom[0] * bottom[3] * (1 - top[3])) / alpha,
        (top[1] * top[3] + bottom[1] * bottom[3] * (1 - top[3])) / alpha,
        (top[2] * top[3] + bottom[2] * bottom[3] * (1 - top[3])) / alpha,
        alpha,
      ];
    }
    function background(element: Element) {
      let resolved: Color = [0, 0, 0, 0];
      let current: Element | null = element;
      while (current) {
        resolved = over(resolved, color(getComputedStyle(current).backgroundColor));
        if (resolved[3] >= 0.999) return resolved;
        current = current.parentElement;
      }
      return over(resolved, color(getComputedStyle(document.documentElement).backgroundColor));
    }

    return targets.flatMap((selector) =>
      [...document.querySelectorAll(selector)].flatMap((element) => {
        if (
          !(element instanceof HTMLElement) ||
          !element.checkVisibility() ||
          (element.textContent ?? "").trim().length === 0
        ) {
          return [];
        }
        const style = getComputedStyle(element);
        const backdrop = background(element);
        const foreground = over(color(style.color), backdrop);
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
  }, selectors);
}

test("normalizes service roots and existing EvidenceOps page URLs idempotently", () => {
  expect([
    "https://evidence.example",
    "https://evidence.example/",
    "https://evidence.example/evidenceops",
    "https://evidence.example/evidenceops/?ignored=1#ignored",
    "https://evidence.example/cloud-run-prefix",
    "https://evidence.example/cloud-run-prefix/",
    "https://evidence.example/cloud-run-prefix/evidenceops/",
  ].map(normalizeEvidenceOpsBaseUrl)).toEqual([
    "https://evidence.example/evidenceops/",
    "https://evidence.example/evidenceops/",
    "https://evidence.example/evidenceops/",
    "https://evidence.example/evidenceops/",
    "https://evidence.example/cloud-run-prefix/evidenceops/",
    "https://evidence.example/cloud-run-prefix/evidenceops/",
    "https://evidence.example/cloud-run-prefix/evidenceops/",
  ]);
});

test("uses the normalized configured EvidenceOps page as the project base", async ({}, testInfo) => {
  const configured = process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL?.trim() ||
    "http://127.0.0.1:4176/evidenceops/";
  expect(testInfo.project.use.baseURL).toBe(normalizeEvidenceOpsBaseUrl(configured));
});

test("runs the complete guided Vertex path with truthful milestones and authority", async ({
  page,
}) => {
  const runtime = await startMockRuntime({ intervalMs: 600 });
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await routeRuntime(page, runtime);

  try {
    await page.goto("./");
    await expect(page.getByText("Vertex AI configured", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Run live evidence check" }).click();

    await expect(page.getByText("Gemini mapping completed", { exact: true })).toBeVisible();
    await expect(page.getByText("Graph validation completed", { exact: true })).toBeVisible();
    await expect(page.getByText("Source revision applied", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Every affected submitted output changes with the source",
      }),
    ).toBeVisible();
    await expect(page.getByText("3 downstream outputs retracted", { exact: true })).toBeVisible();
    await expect(page.getByText("Vertex AI completed", { exact: true })).toBeVisible();
    await expect(page.getByText("Financial authority", { exact: true }).first().locator("..")).toContainText(
      "None",
    );
    const closeout = page.locator("#download-human-review");
    const corrections = page.locator('button[data-demo-action="apply-correction"]');
    await expect(corrections).toHaveCount(3);
    await expect(closeout).toHaveAttribute("aria-disabled", "true");
    await corrections.nth(0).click();
    await corrections.nth(1).click();
    await expect(closeout).toHaveAttribute("aria-disabled", "true");
    await corrections.nth(2).click();
    await expect(closeout).toHaveAttribute("aria-disabled", "false");
    await expect(closeout).toHaveAttribute("href", /^blob:/);
    expect(runtime.requests).toHaveLength(1);
    expectExactSubmission({
      submission: runtime.requests[0]!,
      path: "/api/evidenceops",
      request: sampleRequest,
    });
    expect(consoleErrors).toEqual([]);
  } finally {
    await runtime.close();
  }
});

test("never falls back silently and preserves a custom edit through explicit fixture recovery", async ({
  page,
}) => {
  const runtime = await startMockRuntime({
    fixtureAvailable: true,
    liveFailure: true,
  });
  await routeRuntime(page, runtime);

  try {
    const accessToken = "browser-test-capability";
    const expectedRequest: EvidenceOpsRequest = {
      ...sampleRequest,
      workflowName: "Custom renewal evidence check",
      downstreamOutputs: sampleRequest.downstreamOutputs.map((output) => ({ ...output })),
    };
    await page.goto("./");
    await page.getByRole("button", { name: "Build your own workflow" }).click();
    const workflowName = page.getByLabel("Workflow name");
    await workflowName.fill(expectedRequest.workflowName);
    await page.getByText("Protected deployment capability", { exact: true }).click();
    await page.getByLabel("Bearer token, if the operator enabled one").fill(accessToken);
    await page.getByRole("button", { name: "Run live evidence check" }).click();

    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();
    expect(runtime.requests).toHaveLength(1);
    expectExactSubmission({
      submission: runtime.requests[0]!,
      path: "/api/evidenceops",
      request: expectedRequest,
      authorization: `Bearer ${accessToken}`,
      forbiddenBodyText: [accessToken],
    });
    await expect(page.getByRole("button", { name: "Run labeled fixture" })).toBeVisible();

    await page.getByRole("button", { name: "Retry live service" }).click();
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();
    expect(runtime.requests).toHaveLength(2);
    expectExactSubmission({
      submission: runtime.requests[1]!,
      path: "/api/evidenceops",
      request: expectedRequest,
      forbiddenBodyText: [accessToken],
    });

    await page.getByRole("button", { name: "Edit workflow" }).click();
    await expect(workflowName).toHaveValue(expectedRequest.workflowName);
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();
    expect(runtime.requests).toHaveLength(3);
    expectExactSubmission({
      submission: runtime.requests[2]!,
      path: "/api/evidenceops",
      request: expectedRequest,
      forbiddenBodyText: [accessToken],
    });

    await page.getByRole("button", { name: "Run labeled fixture" }).click();
    await expect(page.getByText("Local fixture · deterministic", { exact: true })).toBeVisible();
    await expect(page.getByText("Custom renewal evidence check · pricing-policy", { exact: true })).toBeVisible();
    expect(runtime.requests).toHaveLength(4);
    expectExactSubmission({
      submission: runtime.requests[3]!,
      path: "/api/evidenceops/fixture",
      request: expectedRequest,
      forbiddenBodyText: [accessToken],
    });

    await page.getByRole("button", { name: "Inspect operation metadata" }).click();
    await expect(page.locator("#operation-log")).toContainText('"mode": "fixture"');

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download receipt JSON" }).click();
    const download = await downloadPromise;
    const stream = await download.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const downloaded = JSON.parse(Buffer.concat(chunks).toString("utf8")) as EvidenceOpsResult;
    expect(downloaded).toMatchObject({
      runId: "browser-fixture-run-0001",
      mapper: {
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
      },
    });
  } finally {
    await runtime.close();
  }
});

test("does not offer fixture recovery when health disables the fixture endpoint", async ({
  page,
}) => {
  const runtime = await startMockRuntime({
    fixtureAvailable: false,
    liveFailure: true,
  });
  await routeRuntime(page, runtime);

  try {
    await page.goto("./");
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Run labeled fixture" })).toBeHidden();
    expect(runtime.requests).toHaveLength(1);
    expectExactSubmission({
      submission: runtime.requests[0]!,
      path: "/api/evidenceops",
      request: sampleRequest,
    });
  } finally {
    await runtime.close();
  }
});

test("provides a sample-filled structured editor with ordered rows and blocks duplicate IDs locally", async ({
  page,
}) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.goto("./");
    await page.getByRole("button", { name: "Build your own workflow" }).click();
    await expect(page.getByLabel("Workflow name")).toHaveValue("Customer renewal quote");
    await expect(page.getByLabel("Original source")).toHaveValue(sampleRequest.originalSource);
    await expect(page.getByLabel("Corrected source")).toHaveValue(sampleRequest.correctedSource);

    const outputIds = page.getByLabel("Output ID");
    const outputKinds = page.getByLabel("Kind");
    await expect(outputIds).toHaveCount(3);
    await page.getByRole("button", { name: "Add output" }).click();
    await expect(outputIds).toHaveCount(4);
    await expect(outputKinds.nth(3)).toHaveValue("agent-output");
    await outputIds.nth(3).fill("follow-up-agent");
    await outputKinds.nth(3).fill("agent-output");
    await page.getByLabel("Summary").nth(3).fill("Follow-up action from corrected source");

    await page.getByRole("button", { name: "Move output up" }).last().focus();
    await page.keyboard.press("Enter");
    expect(await outputIds.evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    )).toEqual([
      "renewal-email",
      "account-note",
      "follow-up-agent",
      "forecast-rollup",
    ]);
    await page.getByRole("button", { name: "Move output down" }).first().click();
    expect(await outputIds.evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    )).toEqual([
      "account-note",
      "renewal-email",
      "follow-up-agent",
      "forecast-rollup",
    ]);

    await outputIds.nth(1).fill("account-note");
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    await expect(page.locator("#editor-status")).toHaveText(
      "Downstream output IDs must be unique.",
    );
    await expect(page.locator("#editor-status")).toHaveAttribute("data-state", "error");
    expect(runtime.requests).toEqual([]);
  } finally {
    await runtime.close();
  }
});

test("keeps native identifier validation valid under Unicode-v pattern semantics", async ({
  page,
}) => {
  test.skip(
    remoteEvidenceOpsServiceRoot !== null,
    "Native identifier-pattern regression is exercised against the local source tree.",
  );
  const runtime = await startMockRuntime();
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  await routeRuntime(page, runtime);

  try {
    await page.goto("./");
    await page.getByRole("button", { name: "Build your own workflow" }).click();

    const identifierInputs = page.locator(
      '#source-key, input[data-output-field="outputId"]',
    );
    await expect(identifierInputs).toHaveCount(4);

    const validation = await identifierInputs.evaluateAll((inputs) =>
      inputs.map((input, index) => {
        if (!(input instanceof HTMLInputElement)) {
          throw new Error("Expected an identifier input.");
        }

        input.value = `identifier:${index + 1}-v2`;
        const valid = {
          checkValidity: input.checkValidity(),
          reportValidity: input.reportValidity(),
          patternMismatch: input.validity.patternMismatch,
        };

        input.value = `identifier ${index + 1}`;
        const space = {
          checkValidity: input.checkValidity(),
          reportValidity: input.reportValidity(),
          patternMismatch: input.validity.patternMismatch,
        };

        input.value = `identifier/${index + 1}`;
        const slash = {
          checkValidity: input.checkValidity(),
          reportValidity: input.reportValidity(),
          patternMismatch: input.validity.patternMismatch,
        };

        return {
          id: input.id,
          attributePattern: input.getAttribute("pattern"),
          propertyPattern: input.pattern,
          valid,
          space,
          slash,
        };
      }),
    );

    expect({ validation, consoleErrors }).toEqual({
      validation: ["source-key", "output-1-outputId", "output-2-outputId", "output-3-outputId"]
        .map((id) => ({
          id,
          attributePattern: "[a-zA-Z0-9._:\\-]+",
          propertyPattern: "[a-zA-Z0-9._:\\-]+",
          valid: {
            checkValidity: true,
            reportValidity: true,
            patternMismatch: false,
          },
          space: {
            checkValidity: false,
            reportValidity: false,
            patternMismatch: true,
          },
          slash: {
            checkValidity: false,
            reportValidity: false,
            patternMismatch: true,
          },
        })),
      consoleErrors: [],
    });
  } finally {
    await runtime.close();
  }
});

test("makes every structured-editor action reachable and operable from the keyboard", async ({
  page,
}) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.goto("./");
    await page.getByRole("button", { name: "Run live evidence check" }).focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Build your own workflow" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Workflow name")).toBeFocused();

    await page.locator("#close-editor").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Run live evidence check" })).toBeVisible();
    await page.locator("#open-editor").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Workflow name")).toBeFocused();

    const reachedIds = new Set<string>();
    const reachedOutputActions = new Set<string>();
    for (let index = 0; index < 80; index += 1) {
      const focused = await page.evaluate(() => {
        const element = document.activeElement;
        return element instanceof HTMLElement
          ? {
              id: element.id,
              outputAction: element.dataset.outputAction ?? "",
            }
          : { id: "", outputAction: "" };
      });
      if (focused.id) reachedIds.add(focused.id);
      if (focused.outputAction) reachedOutputActions.add(focused.outputAction);
      if (focused.id === "close-editor") break;
      await page.keyboard.press("Tab");
    }

    expect([...reachedIds]).toEqual(expect.arrayContaining([
      "workflow-name",
      "source-key",
      "original-source",
      "corrected-source",
      "add-output",
      "run-custom-live",
      "clear-workflow",
      "close-editor",
    ]));
    expect(reachedOutputActions).toEqual(new Set(["up", "down", "remove"]));

    const capability = page.getByText("Protected deployment capability", { exact: true });
    await capability.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.locator("#access-token")).toBeFocused();

    await page.locator("#add-output").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Output ID")).toHaveCount(4);
    await expect(page.getByLabel("Kind").last()).toHaveValue("agent-output");
    await page.getByRole("button", { name: "Remove output" }).last().focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Output ID")).toHaveCount(3);

    await page.locator("#clear-workflow").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Workflow name")).toHaveValue("");
    await expect(page.getByLabel("Output ID")).toHaveCount(1);
    await page.getByLabel("Workflow name").fill(sampleRequest.workflowName);
    await page.getByLabel("Source key").fill(sampleRequest.sourceKey);
    await page.getByLabel("Original source").fill(sampleRequest.originalSource);
    await page.getByLabel("Corrected source").fill(sampleRequest.correctedSource);
    await page.getByLabel("Output ID").first().fill(sampleRequest.downstreamOutputs[0]!.outputId);
    await page.getByLabel("Kind").first().fill(sampleRequest.downstreamOutputs[0]!.kind);
    await page.getByLabel("Summary").first().fill(sampleRequest.downstreamOutputs[0]!.summary);
    for (const output of sampleRequest.downstreamOutputs.slice(1)) {
      await page.locator("#add-output").focus();
      await page.keyboard.press("Enter");
      await page.getByLabel("Output ID").last().fill(output.outputId);
      await page.getByLabel("Kind").last().fill(output.kind);
      await page.getByLabel("Summary").last().fill(output.summary);
    }

    await page.locator('button[data-output-action="down"]').first().focus();
    await page.keyboard.press("Enter");
    expect(await page.getByLabel("Output ID").evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    )).toEqual([
      "account-note",
      "renewal-email",
      "forecast-rollup",
    ]);
    await page.locator('button[data-output-action="up"]').nth(1).focus();
    await page.keyboard.press("Enter");
    expect(await page.getByLabel("Output ID").evaluateAll((inputs) =>
      inputs.map((input) => (input as HTMLInputElement).value),
    )).toEqual([
      "renewal-email",
      "account-note",
      "forecast-rollup",
    ]);
    await page.locator('button[data-output-action="down"]').first().focus();
    await page.keyboard.press("Enter");
    await page.locator("#run-custom-live").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Evidence check complete." })).toBeVisible();
    expect(runtime.requests).toHaveLength(1);
    const expectedRequest: EvidenceOpsRequest = {
      ...sampleRequest,
      downstreamOutputs: [
        { ...sampleRequest.downstreamOutputs[1]! },
        { ...sampleRequest.downstreamOutputs[0]! },
        { ...sampleRequest.downstreamOutputs[2]! },
      ],
    };
    expectExactSubmission({
      submission: runtime.requests[0]!,
      path: "/api/evidenceops",
      request: expectedRequest,
    });
  } finally {
    await runtime.close();
  }
});

test("operates recovery, cascade, and result actions without a pointer", async ({ page }) => {
  const runtime = await startMockRuntime({
    fixtureAvailable: true,
    liveFailure: true,
  });
  await routeRuntime(page, runtime);

  try {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("./");

    const runSample = page.getByRole("button", { name: "Run live evidence check" });
    await runSample.focus();
    await expect(runSample).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();
    expect(runtime.requests).toHaveLength(1);

    const retry = page.getByRole("button", { name: "Retry live service" });
    await retry.focus();
    await expect(retry).toBeFocused();
    await page.keyboard.press("Enter");
    await expect.poll(() => runtime.requests.length).toBe(2);
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();

    const edit = page.getByRole("button", { name: "Edit workflow" });
    await edit.focus();
    await expect(edit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Workflow name")).toBeFocused();
    await page.locator("#run-custom-live").focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => runtime.requests.length).toBe(3);
    await expect(page.getByRole("heading", { name: "The check did not complete." })).toBeVisible();

    const fixture = page.getByRole("button", { name: "Run labeled fixture" });
    await expect(fixture).toBeVisible();
    await fixture.focus();
    await expect(fixture).toBeFocused();
    await page.keyboard.press("Space");
    await expect.poll(() => runtime.requests.length).toBe(4);
    const showFinal = page.getByRole("button", { name: "Show final state" });
    await expect(showFinal).toBeVisible();
    await showFinal.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Evidence check complete." })).toBeVisible();
    await expect(showFinal).toBeHidden();

    const inspect = page.getByRole("button", { name: "Inspect operation metadata" });
    await inspect.focus();
    await expect(inspect).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#operation-details")).toHaveAttribute("open", "");

    const downloadPromise = page.waitForEvent("download");
    const downloadReceipt = page.getByRole("link", { name: "Download receipt JSON" });
    await downloadReceipt.focus();
    await expect(downloadReceipt).toBeFocused();
    await page.keyboard.press("Enter");
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("browser-fixture-run-0001.json");

    const runAnother = page.getByRole("button", { name: "Run another check" });
    await runAnother.focus();
    await expect(runAnother).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(runSample).toBeFocused();

    for (const submission of runtime.requests.slice(0, 3)) {
      expectExactSubmission({
        submission,
        path: "/api/evidenceops",
        request: sampleRequest,
      });
    }
    expectExactSubmission({
      submission: runtime.requests[3]!,
      path: "/api/evidenceops/fixture",
      request: sampleRequest,
    });
  } finally {
    await runtime.close();
  }
});

test("honors reduced motion and resolves the cascade directly to its final state", async ({
  page,
}) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    const cascade = page.locator("#cascade-panel");
    await expect(cascade).toHaveClass(/cascade-panel--complete/);
    await expect(page.getByRole("button", { name: "Show final state" })).toBeHidden();
    const outputStates = await page.locator(".cascade-output--animated").evaluateAll((outputs) =>
      outputs.map((output) => {
        const style = getComputedStyle(output);
        return {
          animationDuration: style.animationDuration,
          animationDelay: style.animationDelay,
          opacity: style.opacity,
          transform: style.transform,
        };
      }),
    );
    expect(outputStates).toEqual([
      { animationDuration: "0s", animationDelay: "0s", opacity: "1", transform: "none" },
      { animationDuration: "0s", animationDelay: "0s", opacity: "1", transform: "none" },
      { animationDuration: "0s", animationDelay: "0s", opacity: "1", transform: "none" },
    ]);
  } finally {
    await runtime.close();
  }
});

test("Show final state ends the normal-motion cascade immediately", async ({ page }) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("./");
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    const skip = page.getByRole("button", { name: "Show final state" });
    await expect(skip).toBeVisible();
    const clickedAt = Date.now();
    await skip.focus();
    await page.keyboard.press("Enter");
    await expect.poll(
      async () => ({
        complete: await page.locator("#cascade-panel").evaluate((panel) =>
          panel.classList.contains("cascade-panel--complete"),
        ),
        skipHidden: await skip.isHidden(),
        opacities: await page.locator(".cascade-output--animated").evaluateAll((outputs) =>
          outputs.map((output) => getComputedStyle(output).opacity),
        ),
      }),
      { timeout: 250 },
    ).toEqual({
      complete: true,
      skipHidden: true,
      opacities: ["1", "1", "1"],
    });
    expect(Date.now() - clickedAt).toBeLessThan(250);
  } finally {
    await runtime.close();
  }
});

test("keeps the CTA, diff, cascade, and receipt in bounds with complete accessible names", async ({
  page,
}) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    await expectWithinViewportWidth(page, "#run-live-sample");
    await page.getByRole("button", { name: "Run live evidence check" }).click();
    await expect(page.getByRole("heading", { name: "Evidence check complete." })).toBeVisible();
    for (const selector of ["#source-diff", "#cascade-text", ".receipt-panel"]) {
      await expectWithinViewportWidth(page, selector);
    }

    await expect(
      page.getByRole("img", { name: "Validated correction dependency graph" }),
    ).toBeVisible();
    await expect(
      page.getByRole("list", { name: "Text correction cascade" }),
    ).toBeVisible();
    const session = await page.context().newCDPSession(page);
    const tree = await session.send("Accessibility.getFullAXTree");
    const namedRoles = new Set(["button", "link", "image", "heading"]);
    const emptyNamedNodes = tree.nodes.filter(
      (node) =>
        !node.ignored &&
        namedRoles.has(node.role?.value ?? "") &&
        !(node.name?.value ?? "").trim(),
    );
    expect(emptyNamedNodes).toEqual([]);
  } finally {
    await runtime.close();
  }
});

test("meets WCAG AA visible-text contrast in ready and completed states", async ({ page }) => {
  const runtime = await startMockRuntime();
  await routeRuntime(page, runtime);

  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("./");
    expect(await visibleTextContrastFailures(page, [
      ".ops-header a",
      "#runtime-label",
      "#ready-view .eyebrow",
      "#ready-view .product-role",
      "#ready-title",
      "#ready-view .hero-copy",
      ".sample-proof span",
      ".sample-proof strong",
      ".ready-actions button",
      ".trust-strip strong",
      ".trust-strip span",
    ])).toEqual([]);

    await page.getByRole("button", { name: "Run live evidence check" }).click();
    await expect(page.getByRole("heading", { name: "Evidence check complete." })).toBeVisible();
    expect(await visibleTextContrastFailures(page, [
      "#result-view .eyebrow",
      "#result-view .product-role",
      "#result-view h2",
      "#result-view h3",
      ".outcome-banner span",
      ".outcome-banner strong",
      ".outcome-banner p",
      ".source-diff span",
      ".source-diff summary",
      ".cascade-source span",
      ".cascade-source strong",
      ".cascade-layer__label",
      ".cascade-output strong",
      ".cascade-output span",
      ".cascade-output p",
      ".cascade-text span",
      ".cascade-text strong",
      ".execution-list dt",
      ".execution-list dd",
      ".receipt-grid dt",
      ".receipt-grid dd",
      ".result-actions button",
      ".result-actions a",
      ".authority-strip strong",
      ".authority-strip span",
    ])).toEqual([]);
  } finally {
    await runtime.close();
  }
});

test("uses local failure artifacts and disables every remote EvidenceOps artifact", async ({}, testInfo) => {
  if (remoteEvidenceOpsServiceRoot === null) {
    expect(testInfo.project.use.trace).toBe("on-first-retry");
    expect(testInfo.project.use.screenshot).toBe("only-on-failure");
    return;
  }

  expect({
    trace: testInfo.project.use.trace,
    screenshot: testInfo.project.use.screenshot,
    video: testInfo.project.use.video,
  }).toEqual({
    trace: "off",
    screenshot: "off",
    video: "off",
  });
});

test("requires the protected capability before remote desktop browser work", async ({}, testInfo) => {
  test.skip(
    remoteEvidenceOpsServiceRoot === null,
    "Remote capability gate skipped: MATCHFLIGHT_EVIDENCEOPS_BASE_URL is not set.",
  );
  test.skip(
    testInfo.project.name !== "desktop",
    "The Pixel 5 remote preflight is read-only and does not use a capability.",
  );
  requireRemoteEvidenceOpsToken();
});

test.describe("remote public EvidenceOps deployment", () => {
  test.describe.configure({ retries: 0 });

  test("uses the project-specific desktop paid journey or mobile read-only preflight", async ({
    page,
  }, testInfo) => {
    test.skip(
      remoteEvidenceOpsServiceRoot === null,
      "Remote public smoke skipped: MATCHFLIGHT_EVIDENCEOPS_BASE_URL is not set.",
    );
    if (remoteEvidenceOpsServiceRoot === null) {
      throw new Error("Remote smoke skip did not stop local execution.");
    }
    if (
      testInfo.project.name !== "desktop" &&
      testInfo.project.name !== "mobile"
    ) {
      throw new Error("Unsupported remote EvidenceOps browser project.");
    }
    let remoteCapability = testInfo.project.name === "desktop"
      ? requireRemoteEvidenceOpsToken()
      : null;
    testInfo.setTimeout(120_000);

    const expectedPageUrl = normalizeEvidenceOpsBaseUrl(
      remoteEvidenceOpsServiceRoot,
    );
    const expectedOrigin = new URL(expectedPageUrl).origin;
    const expectedPagePath = new URL(expectedPageUrl).pathname;
    const expectedHealthUrl = new URL("/health", expectedPageUrl).toString();
    let consoleErrorCount = 0;
    const observedRequests: Array<{
      method: string;
      url: string;
      authorizationPresent: boolean;
    }> = [];
    const requestObservationPromises: Array<Promise<void>> = [];
    async function flushRequestObservations() {
      let settledCount = 0;
      while (settledCount < requestObservationPromises.length) {
        const unsettled = requestObservationPromises.slice(settledCount);
        settledCount += unsettled.length;
        await Promise.all(unsettled);
      }
    }
    page.on("console", (message) => {
      if (message.type() === "error") consoleErrorCount += 1;
    });
    page.on("pageerror", () => {
      consoleErrorCount += 1;
    });
    page.on("request", (request) => {
      if (!/^https?:/.test(request.url())) return;
      const method = request.method();
      const url = request.url();
      requestObservationPromises.push(
        request.headersArray().then((headers) => {
          observedRequests.push({
            method,
            url,
            authorizationPresent: headers.some(
              ({ name }) => name.toLowerCase() === "authorization",
            ),
          });
        }),
      );
    });

    const healthResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        response.url() === expectedHealthUrl,
    );
    const [navigationResponse, healthResponse] = await Promise.all([
      page.goto("./", { waitUntil: "domcontentloaded" }),
      healthResponsePromise,
    ]);
    expect(navigationResponse).not.toBeNull();
    if (navigationResponse === null) {
      throw new Error("Remote EvidenceOps navigation returned no response.");
    }
    expect(navigationResponse.status()).toBe(200);
    expect(navigationResponse.request().redirectedFrom()).toBeNull();
    expect(navigationResponse.request().redirectedTo()).toBeNull();
    expect(navigationResponse.url()).toBe(expectedPageUrl);
    const finalPageUrl = new URL(navigationResponse.url());
    expect(finalPageUrl.origin).toBe(expectedOrigin);
    expect(finalPageUrl.pathname).toBe(expectedPagePath);
    expect(finalPageUrl.search).toBe("");
    expect(finalPageUrl.hash).toBe("");

    expect(healthResponse.status()).toBe(200);
    expect(healthResponse.request().redirectedFrom()).toBeNull();
    expect(healthResponse.request().redirectedTo()).toBeNull();
    expect(healthResponse.url()).toBe(expectedHealthUrl);
    const finalHealthUrl = new URL(healthResponse.url());
    expect(finalHealthUrl.origin).toBe(expectedOrigin);
    expect(finalHealthUrl.pathname).toBe("/health");
    expect(finalHealthUrl.search).toBe("");
    expect(finalHealthUrl.hash).toBe("");
    await flushRequestObservations();
    expect(
      observedRequests.find(
        ({ method, url }) => method === "GET" && url === expectedPageUrl,
      )?.authorizationPresent,
    ).toBe(false);
    expect(
      observedRequests.find(
        ({ method, url }) => method === "GET" && url === expectedHealthUrl,
      )?.authorizationPresent,
    ).toBe(false);

    await expect(page).toHaveURL(expectedPageUrl);
    await expect(page).toHaveTitle("MatchFlight EvidenceOps");
    await expect(
      page.getByRole("heading", {
        name: "See every AI decision a corrected fact should change.",
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Vertex AI configured", { exact: true }),
    ).toBeVisible();

    if (testInfo.project.name === "mobile") {
      await test.step("Pixel 5 read-only deployment preflight", async () => {
        expect(testInfo.project.use.isMobile).toBe(true);
        await page.waitForLoadState("load");
        const runLive = page.getByRole("button", {
          name: "Run live evidence check",
        });
        const openEditor = page.getByRole("button", {
          name: "Build your own workflow",
        });
        await expect(runLive).toBeVisible();
        await expect(runLive).toBeEnabled();
        await expect(openEditor).toBeVisible();
        await expect(openEditor).toBeEnabled();
        for (const selector of [
          ".ops-header",
          "#ready-view",
          ".sample-proof",
          "#run-live-sample",
          "#open-editor",
        ]) {
          await expectWithinViewportWidth(page, selector);
        }
        await page.locator(".ready-actions").scrollIntoViewIfNeeded();
        const actionBounds = await page.locator(".ready-actions").evaluate(
          (element) => {
            const rect = element.getBoundingClientRect();
            return {
              top: rect.top,
              bottom: rect.bottom,
              viewportHeight: window.innerHeight,
            };
          },
        );
        expect(actionBounds.top).toBeGreaterThanOrEqual(-1);
        expect(actionBounds.bottom).toBeLessThanOrEqual(
          actionBounds.viewportHeight + 1,
        );
        const horizontalOverflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        );
        expect(horizontalOverflow).toBe(0);

        await flushRequestObservations();
        const evidenceRequests = observedRequests.filter(({ url }) => {
          const path = new URL(url).pathname;
          return (
            path === "/api/evidenceops" ||
            path === "/api/evidenceops/fixture"
          );
        });
        expect(evidenceRequests).toEqual([]);
        expect(
          observedRequests.filter(({ method }) => method === "POST"),
        ).toEqual([]);
      });
    } else {
      await test.step("desktop single paid Vertex journey", async () => {
        expect(testInfo.project.name).toBe("desktop");
        expect(testInfo.project.use.isMobile).not.toBe(true);
        if (remoteCapability === null) {
          throw new Error("MATCHFLIGHT_EVIDENCEOPS_TOKEN is required.");
        }
        await page
          .getByRole("button", { name: "Build your own workflow" })
          .click();
        await expect(page.getByLabel("Workflow name")).toHaveValue(
          sampleRequest.workflowName,
        );
        await expect(page.getByLabel("Source key")).toHaveValue(
          sampleRequest.sourceKey,
        );
        await expect(page.getByLabel("Original source")).toHaveValue(
          sampleRequest.originalSource,
        );
        await expect(page.getByLabel("Corrected source")).toHaveValue(
          sampleRequest.correctedSource,
        );
        expect(
          await page.getByLabel("Output ID").evaluateAll((inputs) =>
            inputs.map((input) => (input as HTMLInputElement).value),
          ),
        ).toEqual(
          sampleRequest.downstreamOutputs.map(({ outputId }) => outputId),
        );

        await page
          .getByText("Protected deployment capability", { exact: true })
          .click();
        const capabilityInput = page.getByLabel(
          "Bearer token, if the operator enabled one",
        );
        await expect(capabilityInput).toHaveAttribute("type", "password");
        let passwordCleared = false;
        try {
          await capabilityInput.fill(remoteCapability);
          remoteCapability = null;
          await page.locator("#run-custom-live").click();
          passwordCleared = await capabilityInput.evaluate(
            (input) =>
              input instanceof HTMLInputElement && input.value.length === 0,
          );
        } finally {
          remoteCapability = null;
          if (!passwordCleared) {
            await capabilityInput
              .evaluate((input) => {
                if (input instanceof HTMLInputElement) input.value = "";
              })
              .catch(() => {});
          }
        }
        expect(passwordCleared).toBe(true);
        await expect(
          page.getByText("Vertex AI completed", { exact: true }),
        ).toBeVisible({ timeout: 90_000 });
        await expect(
          page.getByRole("heading", {
            name: "Every affected submitted output changes with the source",
          }),
        ).toBeVisible();
        await expect(
          page.getByText("3 downstream outputs retracted", { exact: true }),
        ).toBeVisible();
        await expect(page.locator("#cascade-panel")).toHaveClass(
          /cascade-panel--complete/,
        );
        await expect(
          page.getByRole("heading", { name: "Evidence check complete." }),
        ).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "Inspectable correction record" }),
        ).toBeVisible();
        await expect(
          page
            .getByText("Financial authority", { exact: true })
            .first()
            .locator(".."),
        ).toContainText("None");
        await expect(page.locator("#receipt-scope")).toHaveText("data_use_only");
        await expect(page.locator("#receipt-authority")).toHaveText("false");
        await expect(
          page.getByText("Data use only.", { exact: true }),
        ).toBeVisible();
        await expect(
          page.getByRole("link", { name: "Download receipt JSON" }),
        ).toHaveAttribute("aria-disabled", "false");

        await page
          .getByRole("button", { name: "Inspect operation metadata" })
          .click();
        const operation = JSON.parse(
          await page.locator("#operation-log").innerText(),
        ) as {
          mapper: {
            provider: string;
            mode: string;
            model: string;
            resolvedModelVersion?: string;
          };
          candidateOutputCount: number;
          retractedOutputCount: number;
          rawCustomerTextLogged: boolean;
          financialAuthority: boolean;
        };
        expect(operation).toMatchObject({
          mapper: {
            provider: "google-vertex-ai",
            mode: "vertex-ai",
          },
          candidateOutputCount: 3,
          retractedOutputCount: 3,
          rawCustomerTextLogged: false,
          financialAuthority: false,
        });
        expect(operation.mapper.model.trim().length).toBeGreaterThan(0);
        expect(
          operation.mapper.resolvedModelVersion?.trim().length ?? 0,
        ).toBeGreaterThan(0);
        await expect(page.locator("#mapper-name")).toHaveAttribute(
          "title",
          operation.mapper.resolvedModelVersion!,
        );

        await flushRequestObservations();
        const evidencePosts = observedRequests.filter(
          ({ method, url }) =>
            method === "POST" &&
            new URL(url).pathname === "/api/evidenceops",
        );
        expect(evidencePosts).toHaveLength(1);
        expect(evidencePosts[0]?.authorizationPresent).toBe(true);
        expect(
          observedRequests.some(
            ({ url }) =>
              new URL(url).pathname === "/api/evidenceops/fixture",
          ),
        ).toBe(false);
      });
    }

    await flushRequestObservations();
    expect(observedRequests.length).toBeGreaterThan(0);
    expect(
      observedRequests.every(({ url }) => new URL(url).origin === expectedOrigin),
    ).toBe(true);
    expect(
      observedRequests.filter(
        ({ method, url }) =>
          method === "GET" && new URL(url).pathname === "/health",
      ),
    ).toHaveLength(1);
    expect(
      observedRequests
        .filter(({ authorizationPresent }) => authorizationPresent)
        .map(({ method, url }) => ({
          method,
          path: new URL(url).pathname,
        })),
    ).toEqual(
      testInfo.project.name === "desktop"
        ? [{ method: "POST", path: "/api/evidenceops" }]
        : [],
    );
    await expect(page).toHaveURL(expectedPageUrl);
    expect(consoleErrorCount).toBe(0);
  });
});
