import { afterEach, describe, expect, it, vi } from "vitest";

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
