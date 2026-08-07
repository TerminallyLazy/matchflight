import { describe, expect, it } from "vitest";
import {
  correctionQueueItems,
  createCorrectionCloseoutRecord,
  demoRemediationArtifacts,
  verifiedDemoArtifactIds,
} from "../web/evidenceops/correction-review.js";

const result = {
  runId: "evidenceops-run-1",
  outputs: [
    {
      outputId: "renewal-email",
      kind: "customer-message",
      summary: "Quoted the old discount",
      status: "retracted",
    },
    {
      outputId: "unrelated-note",
      kind: "note",
      summary: "Unrelated",
      status: "unaffected",
    },
  ],
  outcome: { retractedOutputIds: ["renewal-email"] },
  receipt: { receiptId: "a".repeat(64) },
};

describe("human correction review", () => {
  it("exports only a complete operator attestation with no source text or authority", () => {
    expect(correctionQueueItems(result)).toEqual([
      {
        outputId: "renewal-email",
        kind: "customer-message",
        summary: "Quoted the old discount",
      },
    ]);

    const review = createCorrectionCloseoutRecord(
      result,
      ["renewal-email"],
      "2026-08-07T12:00:00.000Z",
    );
    expect(review).toMatchObject({
      formatVersion: "evidenceops-closeout/v1",
      review: {
        status: "human_attested_remediated",
        environment: "operator_attestation",
        outputIds: ["renewal-email"],
      },
      boundary: {
        externalSystemsModifiedByMatchFlight: false,
        externalChangesVerifiedByMatchFlight: false,
        financialAuthority: false,
      },
    });
    expect(JSON.stringify(review)).not.toContain("Quoted the old discount");
    expect(() =>
      createCorrectionCloseoutRecord(result, [], "2026-08-07T12:00:00.000Z"),
    ).toThrow("Every retracted output must be confirmed exactly once");
    expect(() => createCorrectionCloseoutRecord(
      result,
      ["renewal-email", "renewal-email"],
      "2026-08-07T12:00:00.000Z",
    )).toThrow("Every retracted output must be confirmed exactly once");
    expect(() => createCorrectionCloseoutRecord(
      result,
      ["renewal-email"],
      "not-a-timestamp",
    )).toThrow(TypeError);
    expect(() => createCorrectionCloseoutRecord(
      result,
      ["renewal-email"],
      "2026-08-07T12:00:00.000Z",
      "unsupported",
    )).toThrow("Unsupported correction closeout mode");
  });

  it("labels the renewal workspace as synthetic demo evidence", () => {
    const artifacts = demoRemediationArtifacts({
      workflowName: "Customer renewal quote",
      sourceKey: "pricing-policy",
      originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
      correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
    }, result);
    expect(artifacts).toEqual([
      expect.objectContaining({
        outputId: "renewal-email",
        stale: expect.stringContaining("$1,020"),
        corrected: expect.stringContaining("$1,080"),
      }),
    ]);
    expect(verifiedDemoArtifactIds(
      artifacts,
      new Map([["renewal-email", artifacts[0]!.stale]]),
    )).toEqual([]);
    expect(verifiedDemoArtifactIds(
      artifacts,
      new Map([["renewal-email", artifacts[0]!.corrected]]),
    )).toEqual(["renewal-email"]);
    expect(() => verifiedDemoArtifactIds(artifacts, {} as Map<string, string>))
      .toThrow("Demo artifact verification requires artifacts and current content");
    expect(demoRemediationArtifacts({
      workflowName: "Customer renewal quote",
      sourceKey: "pricing-policy",
      originalSource: "Different source",
      correctedSource: "Different correction",
    }, result)).toEqual([]);

    expect(createCorrectionCloseoutRecord(
      result,
      ["renewal-email"],
      "2026-08-07T12:00:00.000Z",
      "internal_demo_sandbox",
    )).toMatchObject({
      review: {
        status: "demo_sandbox_remediated",
        environment: "internal_demo_sandbox",
      },
      evidence: {
        verification: "exact_demo_preset_match",
        syntheticArtifacts: true,
        customerPilot: false,
      },
    });
  });
});
