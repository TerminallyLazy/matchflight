import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EvidenceOpsResultSchema,
  type EvidenceMapProposal,
  type EvidenceMapper,
  type EvidenceOpsOperationLog,
  type EvidenceOpsRequest,
} from "../src/evidence-ops-contracts.js";
import { EvidenceOpsEventSchema } from "../src/evidence-ops-events.js";
import { FixtureEvidenceMapper } from "../src/gemini-evidence-mapper.js";
import { startServer } from "../src/server.js";

const closeCallbacks: Array<() => Promise<void>> = [];

const payload = {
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

afterEach(async () => {
  await Promise.all(closeCallbacks.splice(0).map((close) => close()));
});

function failingLiveMapper(
  propose = vi.fn(async (): Promise<EvidenceMapProposal> => {
    throw new Error("live mapper failed with private provider details");
  }),
): EvidenceMapper {
  return {
    descriptor: {
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
    },
    propose,
  };
}

async function readEvents(response: Response) {
  return (await response.text())
    .trim()
    .split("\n")
    .map((line) => EvidenceOpsEventSchema.parse(JSON.parse(line)));
}

describe("EvidenceOps HTTP transport", () => {
  it("streams one ordered terminal EvidenceOps sequence", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
      evidenceOpsOperationIdFactory: () => "operation-stream-1",
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(payload),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => EvidenceOpsEventSchema.parse(JSON.parse(line)));
    expect(events.map(({ type }) => type)).toEqual([
      "request.accepted",
      "mapper.completed",
      "graph.validated",
      "revision.applied",
      "run.completed",
    ]);
    expect(new Set(events.map(({ operationId }) => operationId))).toEqual(
      new Set(["operation-stream-1"]),
    );
    expect(events.map(({ sequence }) => sequence)).toEqual([1, 2, 3, 4, 5]);
    expect(JSON.stringify(events)).not.toContain(payload.originalSource);
  });

  it("keeps the existing JSON EvidenceOps result when NDJSON is not requested", async () => {
    const logs: EvidenceOpsOperationLog[] = [];
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
      evidenceOpsLogger: (record) => logs.push(record),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const result = EvidenceOpsResultSchema.parse(await response.json());
    expect(result).toMatchObject({
      formatVersion: "evidenceops-result/v1",
      mapper: { mode: "fixture" },
      outcome: {
        decision: "RETRACT_DEPENDENTS",
        retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"],
      },
      authority: { financialAuthority: false, rawCustomerTextLogged: false },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      event: "evidenceops.completed",
      mapperProvider: "local-fixture",
      candidateOutputCount: 3,
      retractedOutputCount: 3,
    });
    expect(JSON.stringify(logs)).not.toContain(payload.originalSource);
  });

  it("requires an exact NDJSON media type during content negotiation", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson-preview, application/json",
      },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({
      formatVersion: "evidenceops-result/v1",
    });
  });

  it("rejects invalid request contracts as JSON before starting an NDJSON stream", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify({
        ...payload,
        correctedSource: payload.originalSource,
      }),
    });

    expect(response.status).toBe(422);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({ error: "evidenceops_rejected" });
  });

  it("rejects malformed JSON with a bounded pre-stream response", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: '{"originalSource":"private source fragment"',
    });
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(JSON.parse(body)).toMatchObject({ error: "invalid_request" });
    expect(body).not.toContain("private source fragment");
  });

  it("streams one bounded terminal failure when the mapper fails", async () => {
    const logs: EvidenceOpsOperationLog[] = [];
    const running = await startServer({
      port: 0,
      evidenceMapper: failingLiveMapper(),
      evidenceOpsOperationIdFactory: () => "operation-failure-1",
      evidenceOpsLogger: (record) => logs.push(record),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(payload),
    });
    const events = await readEvents(response);

    expect(response.status).toBe(200);
    expect(events.map(({ type }) => type)).toEqual([
      "request.accepted",
      "run.failed",
    ]);
    expect(events[1]).toMatchObject({
      operationId: "operation-failure-1",
      sequence: 2,
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
    });
    expect(events.some(({ type }) => type === "run.completed")).toBe(false);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ event: "evidenceops.failed" });
    expect(JSON.stringify(events)).not.toContain(payload.originalSource);
    expect(JSON.stringify(events)).not.toMatch(
      /private provider details|stack|credential/i,
    );
  });

  it("classifies a rejected post-mapper graph as unsafe and non-retryable", async () => {
    const descriptor = new FixtureEvidenceMapper().descriptor;
    const mapper: EvidenceMapper = {
      descriptor,
      async propose(request) {
        return {
          ...descriptor,
          map: {
            formatVersion: "evidence-map/v1",
            summary: "Intentionally incomplete mapper proposal",
            outputs: [
              {
                outputId: request.downstreamOutputs[0]!.outputId,
                dependsOnSource: true,
                parentOutputIds: [],
              },
            ],
          },
        };
      },
    };
    const running = await startServer({
      port: 0,
      evidenceMapper: mapper,
      evidenceOpsOperationIdFactory: () => "operation-unsafe-1",
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(payload),
    });
    const events = await readEvents(response);

    expect(events.map(({ type }) => type)).toEqual([
      "request.accepted",
      "mapper.completed",
      "run.failed",
    ]);
    expect(events[2]).toMatchObject({
      failedStage: "graph_validation",
      reasonCode: "UNSAFE_PROPOSAL_BLOCKED",
      retryable: false,
    });
  });

  it("classifies deterministic revision rejection as non-retryable", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
      evidenceOpsOperationIdFactory: () => "operation-revision-1",
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify({
        ...payload,
        originalSource: "Caf\u00e9 plan",
        correctedSource: "Cafe\u0301 plan",
      }),
    });
    const events = await readEvents(response);

    expect(events.map(({ type }) => type)).toEqual([
      "request.accepted",
      "mapper.completed",
      "graph.validated",
      "run.failed",
    ]);
    expect(events[3]).toMatchObject({
      failedStage: "revision",
      reasonCode: "REVISION_REJECTED",
      retryable: false,
    });
  });

  it("fails the explicit fixture endpoint closed when no fixture mapper is configured", async () => {
    const running = await startServer({
      port: 0,
      evidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops/fixture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ error: "fixture_unavailable" });
  });

  it("reports configured mapper, fixture, and deployment metadata without calling a mapper", async () => {
    const livePropose = vi.fn(async (): Promise<EvidenceMapProposal> => {
      throw new Error("health must not call the live mapper");
    });
    const fixtureMapper = new FixtureEvidenceMapper();
    const fixturePropose = vi.spyOn(fixtureMapper, "propose");
    const running = await startServer({
      port: 0,
      evidenceMapper: failingLiveMapper(livePropose),
      fixtureEvidenceMapper: fixtureMapper,
      evidenceOpsDeployment: {
        revision: "matchflight-evidenceops-00007-abc",
        region: "us-central1",
      },
    });
    closeCallbacks.push(running.close);

    const health = await fetch(`${running.url}/health`).then((response) =>
      response.json(),
    );

    expect(health.evidenceOps).toEqual({
      configured: true,
      liveCallVerified: false,
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
      fixtureAvailable: true,
      deployment: {
        revision: "matchflight-evidenceops-00007-abc",
        region: "us-central1",
      },
    });
    expect(livePropose).not.toHaveBeenCalled();
    expect(fixturePropose).not.toHaveBeenCalled();
  });

  it("uses only the explicitly configured fixture mapper on the fixture endpoint", async () => {
    const running = await startServer({
      port: 0,
      fixtureEvidenceMapper: new FixtureEvidenceMapper(),
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops/fixture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toMatchObject({ mapper: { mode: "fixture" } });
  });

  it("never falls back to the fixture mapper after a live mapper failure", async () => {
    const livePropose = vi.fn(async (): Promise<EvidenceMapProposal> => {
      throw new Error("live mapper unavailable");
    });
    const fixtureMapper = new FixtureEvidenceMapper();
    const fixturePropose = vi.spyOn(fixtureMapper, "propose");
    const running = await startServer({
      port: 0,
      evidenceMapper: failingLiveMapper(livePropose),
      fixtureEvidenceMapper: fixtureMapper,
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}/api/evidenceops`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(502);
    expect(livePropose).toHaveBeenCalledOnce();
    expect(fixturePropose).not.toHaveBeenCalled();
  });

  it.each(["/api/evidenceops", "/api/evidenceops/fixture"])(
    "applies origin, capability, media type, and request-size gates to %s",
    async (pathname) => {
      const liveMapper = new FixtureEvidenceMapper();
      const fixtureMapper = new FixtureEvidenceMapper();
      const livePropose = vi.spyOn(liveMapper, "propose");
      const fixturePropose = vi.spyOn(fixtureMapper, "propose");
      const running = await startServer({
        port: 0,
        evidenceMapper: liveMapper,
        fixtureEvidenceMapper: fixtureMapper,
        evidenceOpsAccessToken: "test-evidenceops-capability",
      });
      closeCallbacks.push(running.close);

      const crossOrigin = await fetch(`${running.url}${pathname}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer test-evidenceops-capability",
          Origin: "https://attacker.example",
        },
        body: JSON.stringify(payload),
      });
      expect(crossOrigin.status).toBe(403);

      const missingCapability = await fetch(`${running.url}${pathname}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      expect(missingCapability.status).toBe(403);

      const wrongMedia = await fetch(`${running.url}${pathname}`, {
        method: "POST",
        headers: { Authorization: "Bearer test-evidenceops-capability" },
        body: JSON.stringify(payload),
      });
      expect(wrongMedia.status).toBe(415);

      const oversized = await fetch(`${running.url}${pathname}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/x-ndjson",
          Authorization: "Bearer test-evidenceops-capability",
        },
        body: JSON.stringify({
          ...payload,
          originalSource: "x".repeat(1_048_577),
        }),
      });
      expect(oversized.status).toBe(400);
      expect(oversized.headers.get("content-type")).toContain("application/json");
      expect(await oversized.json()).toMatchObject({ error: "invalid_request" });
      expect(livePropose).not.toHaveBeenCalled();
      expect(fixturePropose).not.toHaveBeenCalled();
    },
  );

  it.each(
    ["/api/evidenceops", "/api/evidenceops/fixture"].flatMap((pathname) =>
      ["application/json-evil", "application/jsonpatch", "application/json+evil"].map(
        (contentType) => [pathname, contentType] as const,
      ),
    ),
  )("rejects JSON-like media type %s with %s", async (pathname, contentType) => {
    const liveMapper = new FixtureEvidenceMapper();
    const fixtureMapper = new FixtureEvidenceMapper();
    const livePropose = vi.spyOn(liveMapper, "propose");
    const fixturePropose = vi.spyOn(fixtureMapper, "propose");
    const running = await startServer({
      port: 0,
      evidenceMapper: liveMapper,
      fixtureEvidenceMapper: fixtureMapper,
      evidenceOpsAccessToken: "test-evidenceops-capability",
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}${pathname}`, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        Authorization: "Bearer test-evidenceops-capability",
      },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({ error: "application_json_required" });
    expect(livePropose).not.toHaveBeenCalled();
    expect(fixturePropose).not.toHaveBeenCalled();
  });

  it.each(
    ["/api/evidenceops", "/api/evidenceops/fixture"].flatMap((pathname) =>
      [
        "application/json",
        "APPLICATION/JSON",
        " application/json ; charset=utf-8 ",
      ].map((contentType) => [pathname, contentType] as const),
    ),
  )("accepts exact JSON media type %s with %s", async (pathname, contentType) => {
    const liveMapper = new FixtureEvidenceMapper();
    const fixtureMapper = new FixtureEvidenceMapper();
    const livePropose = vi.spyOn(liveMapper, "propose");
    const fixturePropose = vi.spyOn(fixtureMapper, "propose");
    const running = await startServer({
      port: 0,
      evidenceMapper: liveMapper,
      fixtureEvidenceMapper: fixtureMapper,
      evidenceOpsAccessToken: "test-evidenceops-capability",
    });
    closeCallbacks.push(running.close);

    const response = await fetch(`${running.url}${pathname}`, {
      method: "POST",
      headers: {
        "Content-Type": contentType,
        Authorization: "Bearer test-evidenceops-capability",
      },
      body: JSON.stringify(payload),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      formatVersion: "evidenceops-result/v1",
    });
    expect(livePropose).toHaveBeenCalledTimes(pathname.endsWith("/fixture") ? 0 : 1);
    expect(fixturePropose).toHaveBeenCalledTimes(pathname.endsWith("/fixture") ? 1 : 0);
  });
});
