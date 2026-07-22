import { describe, expect, it } from "vitest";
import {
  createEvidenceOpsOperationLog,
  runEvidenceOps,
} from "../src/evidence-ops.js";
import {
  EvidenceOpsResultSchema,
  type EvidenceMap,
  type EvidenceMapper,
  type EvidenceOpsRequest,
} from "../src/evidence-ops-contracts.js";
import type { EvidenceOpsMilestone } from "../src/evidence-ops-events.js";
import { FixtureEvidenceMapper } from "../src/gemini-evidence-mapper.js";

const request = {
  formatVersion: "evidenceops-request/v1",
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
  correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
  downstreamOutputs: [
    { outputId: "renewal-email", kind: "customer-message", summary: "Quoted 15% discount" },
    { outputId: "account-note", kind: "crm-note", summary: "Recorded discounted total" },
    { outputId: "forecast-rollup", kind: "forecast", summary: "Included renewal value" },
  ],
} satisfies EvidenceOpsRequest;

function mapperWith(map: EvidenceMap): EvidenceMapper {
  const descriptor = {
    provider: "local-fixture" as const,
    mode: "fixture" as const,
    model: "test-map-v1",
  };
  return {
    descriptor,
    propose: async () => ({ ...descriptor, map }),
  };
}

describe("EvidenceOps pipeline", () => {
  it("runs Gemini-style mapping through deterministic validation and retraction", async () => {
    const milestones: EvidenceOpsMilestone[] = [];
    const result = await runEvidenceOps(request, {
      mapper: new FixtureEvidenceMapper(),
      now: () => new Date("2026-07-22T12:00:00.000Z"),
      runIdFactory: () => "test-run-0001",
      onMilestone: (milestone) => milestones.push(milestone),
    });

    expect(EvidenceOpsResultSchema.parse(result)).toEqual(result);
    expect(milestones).toEqual([
      {
        type: "mapper.completed",
        mapper: {
          provider: "local-fixture",
          mode: "fixture",
          model: "deterministic-sample-v1",
        },
      },
      { type: "graph.validated", outputCount: 3, edgeCount: 3 },
      { type: "revision.applied", retractedOutputCount: 3 },
    ]);
    expect(JSON.stringify(milestones)).not.toContain("Renewal discount");
    expect(result.outcome.retractedOutputIds).toEqual([
      "renewal-email",
      "account-note",
      "forecast-rollup",
    ]);
    expect(result).toMatchObject({
      formatVersion: "evidenceops-result/v1",
      workflowName: "Customer renewal quote",
      mapper: {
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
      },
      outcome: {
        decision: "RETRACT_DEPENDENTS",
        reason: "SOURCE_SEMANTIC_SUPERSEDED",
        retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"],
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
    });
    expect(result.outputs.map(({ status }) => status)).toEqual([
      "retracted",
      "retracted",
      "retracted",
    ]);
  });

  it.each([
    {
      label: "unknown output",
      message: "unknown output IDs",
      map: {
        formatVersion: "evidence-map/v1",
        summary: "invalid extra output",
        outputs: [
          { outputId: "renewal-email", dependsOnSource: true, parentOutputIds: [] },
          { outputId: "account-note", dependsOnSource: false, parentOutputIds: ["renewal-email"] },
          { outputId: "forecast-rollup", dependsOnSource: false, parentOutputIds: ["account-note"] },
          { outputId: "invented", dependsOnSource: false, parentOutputIds: [] },
        ],
      } satisfies EvidenceMap,
    },
    {
      label: "cycle",
      message: "dependency cycle",
      map: {
        formatVersion: "evidence-map/v1",
        summary: "invalid cycle",
        outputs: [
          { outputId: "renewal-email", dependsOnSource: true, parentOutputIds: ["forecast-rollup"] },
          { outputId: "account-note", dependsOnSource: false, parentOutputIds: ["renewal-email"] },
          { outputId: "forecast-rollup", dependsOnSource: false, parentOutputIds: ["account-note"] },
        ],
      } satisfies EvidenceMap,
    },
  ])("rejects a mapper proposal with $label", async ({ map, message }) => {
    await expect(runEvidenceOps(request, { mapper: mapperWith(map) })).rejects.toThrow(message);
  });

  it("emits operation metadata without raw customer text", async () => {
    const mapper = new FixtureEvidenceMapper();
    const result = await runEvidenceOps(request, {
      mapper,
      now: () => new Date("2026-07-22T12:00:00.000Z"),
      runIdFactory: () => "test-run-0002",
    });
    const log = createEvidenceOpsOperationLog({
      event: "evidenceops.completed",
      runId: result.runId,
      requestDigest: "a".repeat(64),
      mapper: mapper.descriptor,
      candidateOutputCount: request.downstreamOutputs.length,
      durationMs: 81,
      result,
    });

    expect(log).toMatchObject({
      candidateOutputCount: 3,
      retractedOutputCount: 3,
      mapperProvider: "local-fixture",
      rawCustomerTextLogged: false,
      financialAuthority: false,
    });
    expect(JSON.stringify(log)).not.toContain("Renewal discount");
  });
});
