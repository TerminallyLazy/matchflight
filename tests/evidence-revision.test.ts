import { describe, expect, it } from "vitest";
import { EvidenceRevisionTracker } from "../src/evidence-revision.js";

const revision = (number: number, sourceText: string) => ({
  formatVersion: "evidence-revision/v1",
  sourceKey: "pricing-policy",
  revision: number,
  sourceText,
});

describe("EvidenceRevisionTracker", () => {
  it("retracts direct and transitive outputs when source semantics change", () => {
    const tracker = new EvidenceRevisionTracker();
    const original = tracker.ingest(revision(1, "Renewal discount: 15%."));
    tracker.registerOutput({
      outputId: "renewal-email",
      kind: "customer-message",
      summary: "Quoted 15% discount",
      createdAt: "2026-07-22T12:00:00.000Z",
      dependencies: [original.sourceIdentity],
      parentOutputIds: [],
    });
    tracker.registerOutput({
      outputId: "account-note",
      kind: "crm-note",
      summary: "Recorded discounted total",
      createdAt: "2026-07-22T12:00:00.000Z",
      dependencies: [],
      parentOutputIds: ["renewal-email"],
    });
    tracker.registerOutput({
      outputId: "forecast-rollup",
      kind: "forecast",
      summary: "Included renewal value",
      createdAt: "2026-07-22T12:00:00.000Z",
      dependencies: [],
      parentOutputIds: ["account-note"],
    });

    const corrected = tracker.ingest(revision(2, "Renewal discount: 10%."));

    expect(corrected).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["SOURCE_SEMANTIC_SUPERSEDED"],
      retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"],
      scope: "data_use_only",
      financialAuthority: false,
    });
    expect(tracker.state().outputs.map(({ status }) => status)).toEqual([
      "retracted",
      "retracted",
      "retracted",
    ]);
    expect(JSON.stringify(tracker.state())).not.toContain("Renewal discount");
  });

  it("fails closed on gaps, stale revisions, and same-number conflicts", () => {
    const tracker = new EvidenceRevisionTracker();
    expect(tracker.ingest(revision(2, "late first revision"))).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["EVIDENCE_REVISION_GAP"],
    });
    expect(tracker.ingest(revision(1, "original"))).toMatchObject({ decision: "ACCEPT" });
    expect(tracker.ingest(revision(1, "original"))).toMatchObject({
      decision: "NO_CHANGE",
      reasonCodes: ["EVIDENCE_IDEMPOTENT"],
    });
    expect(tracker.ingest(revision(1, "conflict"))).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["EVIDENCE_REVISION_CONFLICT"],
    });
    expect(tracker.ingest(revision(3, "gap"))).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["EVIDENCE_REVISION_GAP"],
    });
    expect(tracker.ingest(revision(2, "changed"))).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
    });
    expect(tracker.ingest(revision(1, "original"))).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["EVIDENCE_REVISION_STALE"],
    });
  });

  it("advances a sequential but semantically unchanged revision without retraction", () => {
    const tracker = new EvidenceRevisionTracker();
    const first = tracker.ingest(revision(1, "same source"));
    const second = tracker.ingest(revision(2, "same source"));

    expect(second).toMatchObject({
      decision: "NO_CHANGE",
      reasonCodes: ["EVIDENCE_REVISION_UNCHANGED"],
      revision: 2,
      sourceIdentity: first.sourceIdentity,
      retractedOutputIds: [],
    });
  });
});
