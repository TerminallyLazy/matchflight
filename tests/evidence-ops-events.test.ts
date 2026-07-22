import { describe, expect, it } from "vitest";
import type { EvidenceOpsResult } from "../src/evidence-ops-contracts.js";
import {
  EvidenceOpsEventSchema,
  createEvidenceOpsEventFactory,
} from "../src/evidence-ops-events.js";

const completedResult: EvidenceOpsResult = {
  formatVersion: "evidenceops-result/v1",
  runId: "evidenceops-run-1",
  executedAt: "2026-07-22T12:00:00.000Z",
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  mapper: {
    provider: "local-fixture",
    mode: "fixture",
    model: "deterministic-sample-v1",
  },
  mapSummary: "One source-dependent output",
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
  ],
  outcome: {
    decision: "RETRACT_DEPENDENTS",
    reason: "SOURCE_SEMANTIC_SUPERSEDED",
    retractedOutputIds: ["renewal-email"],
  },
  receipt: {
    receiptId: "c".repeat(64),
    decision: "RETRACT_DEPENDENTS",
    reasonCodes: ["SEMANTIC_DIGEST_CHANGED"],
    sourceIdentity: "pricing-policy:2",
    supersedesSourceIdentity: "pricing-policy:1",
    retractedOutputIds: ["renewal-email"],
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

describe("EvidenceOps public event protocol", () => {
  it("adds a stable operation ID and increasing sequence", () => {
    const next = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-1",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    });
    const accepted = next({
      type: "request.accepted",
      candidateOutputCount: 3,
    });
    const mapped = next({
      type: "mapper.completed",
      mapper: {
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
      },
    });

    expect(accepted).toMatchObject({
      formatVersion: "evidenceops-event/v1",
      operationId: "evidenceops-operation-1",
      sequence: 1,
      occurredAt: "2026-07-22T12:00:00.000Z",
    });
    expect(mapped.sequence).toBe(2);
    expect(EvidenceOpsEventSchema.parse(mapped)).toEqual(mapped);
  });

  it("keeps failures bounded and source-free", () => {
    const next = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-2",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    });
    const failed = next({
      type: "run.failed",
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
      },
    });
    expect(EvidenceOpsEventSchema.parse(failed)).toEqual(failed);
    expect(JSON.stringify(failed)).not.toMatch(/source|prompt|credential|stack/i);
  });

  it("rejects empty operation IDs and unknown event fields", () => {
    expect(() =>
      createEvidenceOpsEventFactory({ operationId: "" }),
    ).toThrow();

    const accepted = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-3",
    })({
      type: "request.accepted",
      candidateOutputCount: 1,
    });
    expect(
      EvidenceOpsEventSchema.safeParse({ ...accepted, metadata: {} }).success,
    ).toBe(false);
  });

  it("validates the complete terminal result", () => {
    const completed = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-4",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    })({
      type: "run.completed",
      result: completedResult,
    });

    expect(EvidenceOpsEventSchema.parse(completed)).toEqual(completed);
    expect(
      EvidenceOpsEventSchema.safeParse({
        ...completed,
        result: {
          ...completed.result,
          authority: { ...completed.result.authority, canMoveFunds: true },
        },
      }).success,
    ).toBe(false);
  });

  it("keeps every non-terminal event free of source text and dependency edges", () => {
    const next = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-5",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    });
    const events = [
      next({ type: "request.accepted", candidateOutputCount: 3 }),
      next({
        type: "mapper.completed",
        mapper: {
          provider: "local-fixture",
          mode: "fixture",
          model: "deterministic-sample-v1",
        },
      }),
      next({ type: "graph.validated", outputCount: 3, edgeCount: 3 }),
      next({ type: "revision.applied", retractedOutputCount: 3 }),
    ];

    for (const event of events) {
      expect(EvidenceOpsEventSchema.parse(event)).toEqual(event);
    }
    expect(JSON.stringify(events)).not.toMatch(
      /Renewal discount|originalSource|correctedSource|parentOutputIds/,
    );
  });
});
