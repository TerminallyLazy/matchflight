import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyEvidenceOpsDeployment } from "../scripts/verify-evidenceops-deployment.mjs";

const occurredAt = "2026-07-22T12:00:00.000Z";
const operationId = "evidenceops-operation-live-1";
const originalSource = "Annual plan: $1,200. Renewal discount: 15%.";
const correctedSource = "Annual plan: $1,200. Renewal discount: 10%.";
const expectedOutputIds = ["renewal-email", "account-note", "forecast-rollup"];
const digest = (character: string) => character.repeat(64);

const sampleRequest = {
  formatVersion: "evidenceops-request/v1",
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource,
  correctedSource,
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
};

const health = {
  status: "ok",
  evidenceOps: {
    configured: true,
    liveCallVerified: false,
    provider: "google-vertex-ai",
    mode: "vertex-ai",
    model: "gemini-2.5-flash",
    fixtureAvailable: false,
    deployment: {
      revision: "matchflight-evidenceops-00007-abc",
      region: "us-central1",
    },
  },
};

const result = {
  formatVersion: "evidenceops-result/v1",
  runId: "evidenceops-run-live-1",
  executedAt: occurredAt,
  workflowName: sampleRequest.workflowName,
  sourceKey: sampleRequest.sourceKey,
  mapper: {
    provider: "google-vertex-ai",
    mode: "vertex-ai",
    model: "gemini-2.5-flash",
    resolvedModelVersion: "gemini-2.5-flash-001",
    usage: {
      promptTokenCount: 128,
      candidatesTokenCount: 64,
      totalTokenCount: 192,
    },
  },
  mapSummary: "Validated renewal correction cascade.",
  revisions: {
    original: {
      revision: 1,
      sourceIdentity: "pricing-policy:1",
      semanticDigest: digest("a"),
    },
    corrected: {
      revision: 2,
      sourceIdentity: "pricing-policy:2",
      semanticDigest: digest("b"),
    },
  },
  outputs: sampleRequest.downstreamOutputs.map((output, index) => ({
    ...output,
    dependsOnSource: index === 0,
    parentOutputIds: index === 0 ? [] : [expectedOutputIds[index - 1]],
    status: "retracted",
  })),
  outcome: {
    decision: "RETRACT_DEPENDENTS",
    reason: "SOURCE_SEMANTIC_SUPERSEDED",
    retractedOutputIds: expectedOutputIds,
  },
  receipt: {
    receiptId: digest("c"),
    decision: "RETRACT_DEPENDENTS",
    reasonCodes: ["SOURCE_SEMANTIC_SUPERSEDED"],
    sourceIdentity: "pricing-policy:2",
    supersedesSourceIdentity: "pricing-policy:1",
    retractedOutputIds: expectedOutputIds,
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

function envelope(sequence: number, event: Record<string, unknown>) {
  return {
    formatVersion: "evidenceops-event/v1",
    operationId,
    sequence,
    occurredAt,
    ...event,
  };
}

function validEvents() {
  return [
    envelope(1, { type: "request.accepted", candidateOutputCount: 3 }),
    envelope(2, { type: "mapper.completed", mapper: result.mapper }),
    envelope(3, { type: "graph.validated", outputCount: 3, edgeCount: 3 }),
    envelope(4, { type: "revision.applied", retractedOutputCount: 3 }),
    envelope(5, { type: "run.completed", result }),
  ];
}

type FakeOptions = {
  healthBody?: unknown;
  healthStatus?: number;
  healthContentType?: string;
  runBody?: unknown;
  runStatus?: number;
  runContentType?: string;
};

type CapturedRequest = {
  method: string;
  path: string;
  headers: IncomingMessage["headers"];
  body: string;
};

const closeCallbacks: Array<() => Promise<void>> = [];

afterEach(async () => {
  await Promise.all(closeCallbacks.splice(0).map((close) => close()));
});

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += chunk.toString();
  return body;
}

function serializeBody(body: unknown, contentType: string): string {
  if (typeof body === "string") return body;
  if (contentType.includes("application/x-ndjson")) {
    return (body as unknown[]).map((value) => JSON.stringify(value)).join("\n") + "\n";
  }
  return JSON.stringify(body);
}

async function startFakeService(options: FakeOptions = {}) {
  const requests: CapturedRequest[] = [];
  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const body = await readBody(request);
    requests.push({
      method: request.method ?? "",
      path: request.url ?? "",
      headers: request.headers,
      body,
    });

    if (request.url === "/health") {
      const contentType = options.healthContentType ?? "application/json";
      response.writeHead(options.healthStatus ?? 200, { "Content-Type": contentType });
      response.end(serializeBody(options.healthBody ?? health, contentType));
      return;
    }

    const contentType = options.runContentType ?? "application/x-ndjson";
    response.writeHead(options.runStatus ?? 200, { "Content-Type": contentType });
    response.end(serializeBody(options.runBody ?? validEvents(), contentType));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  closeCallbacks.push(
    () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  );
  return { baseUrl: `http://127.0.0.1:${address.port}`, requests };
}

async function expectRejected(
  options: FakeOptions,
  pattern: RegExp,
): Promise<void> {
  const fake = await startFakeService(options);
  await expect(
    verifyEvidenceOpsDeployment({
      baseUrl: fake.baseUrl,
      allowHttpForTest: true,
    }),
  ).rejects.toThrow(pattern);
}

describe("EvidenceOps deployment verifier", () => {
  it("returns a sanitized proof for one configured Vertex AI completion", async () => {
    const fake = await startFakeService();
    const token = "deployment-verifier-secret";
    const proof = await verifyEvidenceOpsDeployment({
      baseUrl: fake.baseUrl,
      token,
      allowHttpForTest: true,
    });

    expect(proof).toEqual({
      formatVersion: "evidenceops-deployment-proof/v1",
      health: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
        region: "us-central1",
        deploymentRevision: "matchflight-evidenceops-00007-abc",
      },
      run: {
        operationId,
        runId: "evidenceops-run-live-1",
        receiptId: digest("c"),
        mapperProvider: "google-vertex-ai",
        mapperMode: "vertex-ai",
        mapperModel: "gemini-2.5-flash",
        candidateOutputCount: 3,
        validatedOutputCount: 3,
        dependencyEdgeCount: 3,
        retractedOutputCount: 3,
        reasonCodes: ["SOURCE_SEMANTIC_SUPERSEDED"],
        scope: "data_use_only",
        financialAuthority: false,
        canSign: false,
        canSettle: false,
        canMoveFunds: false,
        inputRetention: "none",
        rawCustomerTextLogged: false,
      },
    });
    expect(JSON.stringify(proof)).not.toMatch(
      /Renewal discount|originalSource|correctedSource|deployment-verifier-secret/,
    );
    expect(fake.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /health",
      "POST /api/evidenceops",
    ]);
    expect(fake.requests[0]?.headers.authorization).toBe(`Bearer ${token}`);
    expect(fake.requests[1]?.headers.authorization).toBe(`Bearer ${token}`);
    expect(fake.requests[1]?.headers.accept).toBe("application/x-ndjson");
    expect(fake.requests[1]?.headers["content-type"]).toContain("application/json");
    expect(JSON.parse(fake.requests[1]?.body ?? "")).toEqual(sampleRequest);
    expect(fake.requests.every(({ path }) => !path.includes(token))).toBe(true);
  });

  it("requires HTTPS unless test-only HTTP is passed directly", async () => {
    const fake = await startFakeService();
    await expect(
      verifyEvidenceOpsDeployment({ baseUrl: fake.baseUrl }),
    ).rejects.toThrow(/HTTPS/i);
    expect(fake.requests).toEqual([]);
  });

  it.each([
    ["unconfigured", { ...health.evidenceOps, configured: false }],
    ["fixture", { ...health.evidenceOps, provider: "local-fixture", mode: "fixture" }],
    ["wrong provider", { ...health.evidenceOps, provider: "other-provider" }],
    ["wrong mode", { ...health.evidenceOps, mode: "fixture" }],
    ["absent model", { ...health.evidenceOps, model: "" }],
    ["absent region", { ...health.evidenceOps, deployment: { revision: health.evidenceOps.deployment.revision } }],
    ["absent revision", { ...health.evidenceOps, deployment: { region: health.evidenceOps.deployment.region } }],
  ])("rejects %s health", async (_name, evidenceOps) => {
    await expectRejected(
      { healthBody: { ...health, evidenceOps } },
      /health|configured|provider|mode|model|region|revision/i,
    );
  });

  it("rejects a mapper descriptor that disagrees with health", async () => {
    const events = validEvents();
    events[1] = envelope(2, {
      type: "mapper.completed",
      mapper: { ...result.mapper, model: "gemini-wrong-model" },
    });
    await expectRejected({ runBody: events }, /mapper|health|model|mismatch/i);
  });

  it.each([
    ["reordered", () => {
      const events = validEvents();
      [events[1], events[2]] = [events[2]!, events[1]!];
      return events;
    }],
    ["missing", () => validEvents().filter((event) => event.type !== "graph.validated")],
    ["duplicate", () => {
      const events = validEvents();
      return [events[0]!, events[1]!, events[1]!, ...events.slice(2)];
    }],
    ["wrong sequence", () => validEvents().map((event, index) => index === 2 ? { ...event, sequence: 9 } : event)],
    ["mixed operation", () => validEvents().map((event, index) => index === 3 ? { ...event, operationId: "other-operation" } : event)],
  ])("rejects a %s event sequence", async (_name, buildEvents) => {
    await expectRejected({ runBody: buildEvents() }, /event|sequence|order|operation/i);
  });

  it("rejects a stream without a terminal completion", async () => {
    await expectRejected({ runBody: validEvents().slice(0, 4) }, /terminal|completed/i);
  });

  it("rejects a failed terminal without exposing server or token details", async () => {
    const token = "never-print-this-token";
    const events = validEvents().slice(0, 1);
    events.push(envelope(2, {
      type: "run.failed",
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
      },
      serverDetail: token,
    }));
    const fake = await startFakeService({ runBody: events });

    let message = "";
    try {
      await verifyEvidenceOpsDeployment({
        baseUrl: fake.baseUrl,
        token,
        allowHttpForTest: true,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toMatch(/failed|event/i);
    expect(message).not.toContain(token);
  });

  it.each([
    ["wrong retraction set", { outcome: { ...result.outcome, retractedOutputIds: expectedOutputIds.slice(0, 2) } }],
    ["wrong receipt set", { receipt: { ...result.receipt, retractedOutputIds: expectedOutputIds.slice(0, 2) } }],
    ["wrong retraction count", null],
    ["non-data-use scope", { authority: { ...result.authority, scope: "financial" } }],
    ["financial authority", { authority: { ...result.authority, financialAuthority: true } }],
    ["raw text logging", { authority: { ...result.authority, rawCustomerTextLogged: true } }],
    ["signing authority", { authority: { ...result.authority, canSign: true } }],
  ])("rejects %s", async (name, resultPatch) => {
    const events = validEvents();
    if (name === "wrong retraction count") {
      events[3] = envelope(4, { type: "revision.applied", retractedOutputCount: 2 });
    } else {
      events[4] = envelope(5, {
        type: "run.completed",
        result: { ...result, ...resultPatch },
      });
    }
    await expectRejected({ runBody: events }, /authority|scope|retract|result|event/i);
  });

  it.each([
    ["original source", originalSource],
    ["corrected source", correctedSource],
  ])("rejects %s leakage from the streamed result", async (_name, sourceText) => {
    const events = validEvents();
    events[4] = envelope(5, {
      type: "run.completed",
      result: { ...result, mapSummary: sourceText },
    });
    await expectRejected({ runBody: events }, /source|sensitive|unsafe|leak/i);
  });

  it("rejects unknown sensitive event fields", async () => {
    const events = validEvents();
    events[2] = { ...events[2]!, credential: "provider-secret" };
    await expectRejected({ runBody: events }, /event|field|unsafe|malformed/i);
  });

  it("rejects sensitive text smuggled through an allowlisted proof identifier", async () => {
    const events = validEvents().map((event) => ({
      ...event,
      operationId: "private customer credential",
    }));
    await expectRejected({ runBody: events }, /operation|identifier|malformed|unsafe/i);
  });

  it.each([
    ["health status", { healthStatus: 503 }],
    ["run status", { runStatus: 502 }],
    ["health content type", { healthContentType: "text/plain" }],
    ["run content type", { runContentType: "application/json" }],
    ["malformed health body", { healthBody: "{not-json" }],
    ["empty NDJSON body", { runBody: "" }],
    ["malformed NDJSON", { runBody: `${JSON.stringify(validEvents()[0])}\n{not-json\n` }],
  ])("fails closed on %s", async (_name, options) => {
    await expectRejected(options, /health|response|status|content-type|JSON|NDJSON|event/i);
  });

  it("passes abort signals to fetch and bounds timeout failures", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("request timed out with private detail", "TimeoutError");
    });
    await expect(
      verifyEvidenceOpsDeployment({
        baseUrl: "https://evidenceops.example",
        token: "timeout-secret",
        fetchImpl,
      }),
    ).rejects.toThrow(/request|timeout|health/i);
    await verifyEvidenceOpsDeployment({
      baseUrl: "https://evidenceops.example",
      token: "timeout-secret",
      fetchImpl,
    }).catch((error: unknown) => {
      expect(String(error)).not.toContain("timeout-secret");
      expect(String(error)).not.toContain("private detail");
    });
  });
});
