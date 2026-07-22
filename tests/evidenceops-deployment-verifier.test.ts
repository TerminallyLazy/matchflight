import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyEvidenceOpsDeployment } from "../scripts/verify-evidenceops-deployment.mjs";

const occurredAt = "2026-07-22T12:00:00.000Z";
const operationId = "evidenceops-operation-live-1";
const originalSource = "Annual plan: $1,200. Renewal discount: 15%.";
const correctedSource = "Annual plan: $1,200. Renewal discount: 10%.";
const expectedOutputIds = ["renewal-email", "account-note", "forecast-rollup"];
const digest = (character: string) => character.repeat(64);
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const proofId = (value: string) => `sha256:${sha256(value)}`;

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
      sourceIdentity: `evidence:pricing-policy:revision:1:${sha256(originalSource)}`,
      semanticDigest: sha256(originalSource),
    },
    corrected: {
      revision: 2,
      sourceIdentity: `evidence:pricing-policy:revision:2:${sha256(correctedSource)}`,
      semanticDigest: sha256(correctedSource),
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
    sourceIdentity: `evidence:pricing-policy:revision:2:${sha256(correctedSource)}`,
    supersedesSourceIdentity: `evidence:pricing-policy:revision:1:${sha256(originalSource)}`,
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
  runContentLength?: number;
  redirectHealth?: boolean;
  redirectRun?: boolean;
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

    if (request.url === "/health" && options.redirectHealth) {
      response.writeHead(302, { Location: "/redirected-health" });
      response.end();
      return;
    }
    if (request.url === "/api/evidenceops" && options.redirectRun) {
      response.writeHead(307, { Location: "/redirected-run" });
      response.end();
      return;
    }

    if (request.url === "/health" || request.url === "/redirected-health") {
      const contentType = options.healthContentType ?? "application/json";
      response.writeHead(options.healthStatus ?? 200, { "Content-Type": contentType });
      response.end(serializeBody(options.healthBody ?? health, contentType));
      return;
    }

    const contentType = options.runContentType ?? "application/x-ndjson";
    response.writeHead(options.runStatus ?? 200, {
      "Content-Type": contentType,
      ...(options.runContentLength === undefined
        ? {}
        : { "Content-Length": String(options.runContentLength) }),
    });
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

async function startOversizedStreamingService() {
  const totalBytes = 4 * 1024 * 1024;
  const chunk = Buffer.alloc(64 * 1024, "x");
  let bytesWritten = 0;
  let resolveClosed!: () => void;
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve;
  });
  const server = createServer((request, response) => {
    if (request.url === "/health") {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.end(JSON.stringify(health));
      return;
    }
    response.writeHead(200, { "Content-Type": "application/x-ndjson" });
    const timer = setInterval(() => {
      if (response.destroyed) {
        clearInterval(timer);
        return;
      }
      bytesWritten += chunk.byteLength;
      response.write(chunk);
      if (bytesWritten >= totalBytes) {
        clearInterval(timer);
        response.end();
      }
    }, 1);
    response.once("close", () => {
      clearInterval(timer);
      resolveClosed();
    });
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
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    closed,
    totalBytes,
    bytesWritten: () => bytesWritten,
  };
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
        operationId: proofId(operationId),
        runId: proofId("evidenceops-run-live-1"),
        receiptId: proofId(digest("c")),
        mapperProvider: "google-vertex-ai",
        mapperMode: "vertex-ai",
        mapperModel: "gemini-2.5-flash",
        mapperResolvedModelVersion: "gemini-2.5-flash-001",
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

  it("rejects a live completion with no resolved model provenance", async () => {
    const events = structuredClone(validEvents());
    const mapped = events[1]!.mapper as Partial<typeof result.mapper>;
    const completed = events[4]!.result as typeof result;
    delete mapped.resolvedModelVersion;
    delete (completed.mapper as Partial<typeof result.mapper>).resolvedModelVersion;
    await expectRejected({ runBody: events }, /resolved|model|provenance/i);
  });

  it("rejects mismatched resolved model versions across mapper events", async () => {
    const events = structuredClone(validEvents());
    const completed = events[4]!.result as typeof result;
    completed.mapper = {
      ...completed.mapper,
      resolvedModelVersion: "gemini-2.5-flash-002",
    };
    await expectRejected({ runBody: events }, /resolved|model|mismatch/i);
  });

  it("includes sanitized resolved model provenance in the proof", async () => {
    const fake = await startFakeService();
    const proof = await verifyEvidenceOpsDeployment({
      baseUrl: fake.baseUrl,
      allowHttpForTest: true,
    });
    expect(proof.run.mapperResolvedModelVersion).toBe("gemini-2.5-flash-001");
  });

  it.each(["gemini-2.5-flash", "gemini-2.5-flash-001"])(
    "accepts trusted resolved-model form %s",
    async (resolvedModelVersion) => {
      const events = structuredClone(validEvents());
      (events[1]!.mapper as typeof result.mapper).resolvedModelVersion = resolvedModelVersion;
      const completed = events[4]!.result as typeof result;
      completed.mapper = { ...completed.mapper, resolvedModelVersion };
      const fake = await startFakeService({ runBody: events });
      const proof = await verifyEvidenceOpsDeployment({
        baseUrl: fake.baseUrl,
        allowHttpForTest: true,
      });
      expect(proof.run.mapperResolvedModelVersion).toBe(resolvedModelVersion);
    },
  );

  it.each([
    "gemini-2.5-flash-private",
    `gemini-2.5-flash-${Buffer.from(originalSource).toString("base64url")}`,
  ])("rejects untrusted resolved-model metadata %s", async (untrusted) => {
    const events = structuredClone(validEvents());
    (events[1]!.mapper as typeof result.mapper).resolvedModelVersion = untrusted;
    const completed = events[4]!.result as typeof result;
    completed.mapper = { ...completed.mapper, resolvedModelVersion: untrusted };
    await expectRejected({ runBody: events }, /resolved|model|trusted|format/i);
  });

  it("rejects a trusted-shaped resolved model when it equals the bearer token", async () => {
    const token = "gemini-2.5-flash-001";
    const fake = await startFakeService();
    await expect(
      verifyEvidenceOpsDeployment({
        baseUrl: fake.baseUrl,
        token,
        allowHttpForTest: true,
      }),
    ).rejects.toThrow(/token|metadata|resolved|unsafe/i);
  });

  it("rejects mapper usage that changes between completion and terminal proof", async () => {
    const events = structuredClone(validEvents());
    const completed = events[4]!.result as typeof result;
    completed.mapper = {
      ...completed.mapper,
      usage: { ...completed.mapper.usage, totalTokenCount: 999 },
    };
    await expectRejected({ runBody: events }, /usage|mapper|mismatch|provenance/i);
  });

  it("rejects a disconnected topology even when all three IDs are listed as retracted", async () => {
    const events = structuredClone(validEvents());
    events[2] = envelope(3, { type: "graph.validated", outputCount: 3, edgeCount: 0 });
    const completed = events[4]!.result as typeof result;
    completed.outputs = completed.outputs.map((output) => ({
      ...output,
      dependsOnSource: false,
      parentOutputIds: [],
    }));
    await expectRejected({ runBody: events }, /topology|reachable|edge|retract/i);
  });

  it("rejects a graph milestone edge count that does not match the returned topology", async () => {
    const events = structuredClone(validEvents());
    events[2] = envelope(3, { type: "graph.validated", outputCount: 3, edgeCount: 4 });
    await expectRejected({ runBody: events }, /topology|edge|count/i);
  });

  it.each([
    ["identical revision identity and digest", (completed: typeof result) => {
      completed.revisions.corrected = { ...completed.revisions.original, revision: 2 };
      completed.receipt.sourceIdentity = completed.revisions.corrected.sourceIdentity;
    }],
    ["unordered revisions", (completed: typeof result) => {
      completed.revisions.corrected.revision = 1;
    }],
    ["unrelated superseded identity", (completed: typeof result) => {
      completed.receipt.supersedesSourceIdentity = "evidence:unrelated:revision:1:deadbeef";
    }],
    ["missing superseded identity", (completed: typeof result) => {
      delete (completed.receipt as Partial<typeof result.receipt>).supersedesSourceIdentity;
    }],
    ["receipt source identity mismatch", (completed: typeof result) => {
      completed.receipt.sourceIdentity = completed.revisions.original.sourceIdentity;
    }],
  ])("rejects %s", async (_name, mutate) => {
    const events = structuredClone(validEvents());
    mutate(events[4]!.result as typeof result);
    await expectRejected({ runBody: events }, /revision|digest|identity|supersed|receipt/i);
  });

  it.each([
    ["health redirect", { redirectHealth: true }],
    ["307 run redirect", { redirectRun: true }],
  ])("rejects a real HTTP %s", async (_name, options) => {
    const fake = await startFakeService(options);
    await expect(
      verifyEvidenceOpsDeployment({ baseUrl: fake.baseUrl, allowHttpForTest: true }),
    ).rejects.toThrow(/redirect|URL|response/i);
    expect(fake.requests.some(({ path }) => path.startsWith("/redirected-"))).toBe(false);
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

  it("rejects a response identifier equal to the bearer token", async () => {
    const token = "token-live-123";
    const events = validEvents().map((event) => ({ ...event, operationId: token }));
    const fake = await startFakeService({ runBody: events });
    await expect(
      verifyEvidenceOpsDeployment({
        baseUrl: fake.baseUrl,
        token,
        allowHttpForTest: true,
      }),
    ).rejects.toThrow(/token|identifier|metadata|unsafe/i);
  });

  it("hashes source-shaped base64url identifiers before emitting proof", async () => {
    const sourceShapedId = Buffer.from(originalSource).toString("base64url");
    const events = structuredClone(validEvents()).map((event) => ({
      ...event,
      operationId: sourceShapedId,
    }));
    const fake = await startFakeService({ runBody: events });
    const proof = await verifyEvidenceOpsDeployment({
      baseUrl: fake.baseUrl,
      allowHttpForTest: true,
    });
    expect(proof.run.operationId).toBe(proofId(sourceShapedId));
    expect(JSON.stringify(proof)).not.toContain(sourceShapedId);
    expect(Buffer.from(proof.run.operationId, "base64url").toString()).not.toContain(originalSource);
  });

  it.each([
    ["untrusted model", { model: "gemini-2.5-flash-private-token" }],
    ["untrusted region", { deployment: { ...health.evidenceOps.deployment, region: "secret-region" } }],
    ["untrusted revision", { deployment: { ...health.evidenceOps.deployment, revision: "totally-secret" } }],
  ])("rejects %s metadata", async (_name, patch) => {
    await expectRejected(
      { healthBody: { ...health, evidenceOps: { ...health.evidenceOps, ...patch } } },
      /model|region|revision|trusted|expected/i,
    );
  });

  it("pre-rejects an oversized declared Content-Length", async () => {
    await expectRejected(
      { runContentLength: 2 * 1024 * 1024 + 1 },
      /content-length|size|limit/i,
    );
  });

  it("cancels a streamed response immediately after the byte cap", async () => {
    const fake = await startOversizedStreamingService();
    await expect(
      verifyEvidenceOpsDeployment({ baseUrl: fake.baseUrl, allowHttpForTest: true }),
    ).rejects.toThrow(/size|limit|exceed/i);
    await fake.closed;
    expect(fake.bytesWritten()).toBeLessThan(fake.totalBytes);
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
