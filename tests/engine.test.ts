import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MatchFlightEngine, replay, verifyReport } from "../src/engine.js";
import { parseNdjson } from "../src/storage.js";
import {
  REPORT_UNKNOWN_FIELD_CASES,
  type MutablePersistedReport,
} from "./report-unknown-field-cases.js";

function fixture(name: string): unknown[] {
  return parseNdjson(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
}

describe("MatchFlightEngine", () => {
  it("accepts a proof-shaped goal provisionally and records its evidence dependency", () => {
    const report = replay(fixture("normal-goal.ndjson"));

    expect(report.counts).toEqual({ accepted: 2, quarantined: 0, retracted: 0, escalated: 0 });
    expect(report.outputs).toHaveLength(1);
    expect(report.outputs[0]).toMatchObject({ kind: "goal-observation", status: "active" });
    expect(report.receipts[1]).toMatchObject({
      decision: "ACCEPT_AS_PROVISIONAL",
      proofStatus: "shape-valid",
      proof: { status: "shape-valid", network: "synthetic", method: "synthetic-proof-shape" },
      reasonCodes: ["SOURCE_ACCEPTED"],
      financialAuthority: false,
    });
  });

  it("retracts every dependent output after Action Amend", () => {
    const report = replay(fixture("correction-goal.ndjson"));
    const correction = report.receipts.at(-1);
    const original = report.outputs.find((output) => output.kind === "goal-observation");
    const retraction = report.outputs.find((output) => output.kind === "retraction");

    expect(report.counts.retracted).toBe(1);
    expect(correction).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["AMEND_TARGET_FOUND"],
      supersedesSourceIdentity: "2607002:92:101",
    });
    expect(original).toMatchObject({ status: "retracted", retractedByReceiptId: correction?.receiptId });
    expect(retraction).toMatchObject({ status: "active" });
    expect(correction?.retractedOutputIds).toContain(original?.outputId);
    expect(correction?.retractedOutputIds).toEqual(expect.arrayContaining([
      "agent-a.goal-alert",
      "agent-b.market-note",
      "agent-c.rollup",
    ]));
    expect(report.outputs.find((output) => output.outputId === "agent-c.rollup")).toMatchObject({
      origin: "external-agent",
      status: "retracted",
      parentOutputIds: ["agent-a.goal-alert", "agent-b.market-note"],
    });
  });

  it("quarantines a sequence gap before creating a downstream output", () => {
    const report = replay(fixture("sequence-gap.ndjson"));

    expect(report.counts.quarantined).toBe(1);
    expect(report.receipts.at(-1)?.reasonCodes).toEqual(["SEQUENCE_GAP"]);
    expect(report.outputs).toHaveLength(0);
  });

  it("buffers a gap and restores continuity when the missing event arrives", () => {
    const [baseline, gap] = fixture("sequence-gap.ndjson") as Array<{ event: Record<string, unknown> }>;
    const backfill = structuredClone(gap);
    backfill.event.id = 21;
    backfill.event.seq = 51;
    backfill.event.ts = 1783706430000;
    backfill.event.action = "comment";
    const later = structuredClone(gap);
    later.event.id = 23;
    later.event.seq = 53;
    later.event.ts = 1783706490000;
    later.event.action = "comment";

    const report = replay([baseline, gap, backfill, later]);
    expect(report.counts).toEqual({ accepted: 4, quarantined: 1, retracted: 0, escalated: 0 });
    expect(report.receipts[1]?.reasonCodes).toEqual(["SEQUENCE_GAP"]);
    expect(report.receipts.map((receipt) => receipt.sourceReference.seq)).toEqual([50, 52, 51, 52, 53]);
    expect(report.outputs).toHaveLength(1);
    expect(report.outputs[0]?.dependencies).toEqual(["2607003:93:52"]);
  });

  it("rejects external outputs that depend on quarantined evidence", () => {
    const [baseline, gap] = fixture("sequence-gap.ndjson");
    const engine = new MatchFlightEngine();
    engine.ingest(baseline);
    engine.ingest(gap);

    expect(() => engine.registerOutput({
      outputId: "unsafe.gap-output",
      kind: "notification",
      summary: "Must not become active.",
      createdAt: "2026-07-10T18:01:30.000Z",
      dependencies: ["2607003:93:52"],
      parentOutputIds: [],
    })).toThrow(/unaccepted source dependencies/);
  });

  it("allows a dropped overflow event to be retried after bounded gap recovery", () => {
    const [baseline, gap] = fixture("sequence-gap.ndjson") as Array<{ event: Record<string, unknown> }>;
    const overflow = structuredClone(gap);
    overflow.event.id = 23;
    overflow.event.seq = 53;
    overflow.event.ts = 1783706490000;
    overflow.event.action = "comment";
    const backfill = structuredClone(gap);
    backfill.event.id = 21;
    backfill.event.seq = 51;
    backfill.event.ts = 1783706430000;
    backfill.event.action = "comment";
    const engine = new MatchFlightEngine({ maxBufferedPerStream: 1 });

    engine.ingest(baseline);
    engine.ingest(gap);
    engine.ingest(overflow);
    engine.ingest(backfill);
    const retry = engine.ingest(overflow);

    expect(retry).toMatchObject({
      decision: "ACCEPT_AS_PROVISIONAL",
      reasonCodes: ["SOURCE_ACCEPTED"],
    });
    expect(engine.report().receipts.map((receipt) => receipt.sourceReference.seq)).toEqual([
      50, 52, 53, 51, 52, 53,
    ]);
  });

  it("fails closed when proof verification fails", () => {
    const report = replay(fixture("proof-failure.ndjson"));

    expect(report.receipts.at(-1)).toMatchObject({
      decision: "QUARANTINE",
      proofStatus: "failed",
      reasonCodes: ["PROOF_FAILED"],
    });
    expect(report.outputs).toHaveLength(0);
  });

  it("processes exact duplicates idempotently and conflicting duplicates as unsafe", () => {
    const [first] = fixture("normal-goal.ndjson");
    const exactEngine = new MatchFlightEngine();
    exactEngine.ingest(first);
    const exactDuplicate = exactEngine.ingest(first);
    expect(exactDuplicate).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["DUPLICATE_IDEMPOTENT"],
    });

    const conflictEngine = new MatchFlightEngine();
    conflictEngine.ingest(first);
    const conflicting = structuredClone(first) as { event: { action: string } };
    conflicting.event.action = "goal";
    const conflict = conflictEngine.ingest(conflicting);
    expect(conflict.reasonCodes).toEqual(["DUPLICATE_CONFLICT"]);
  });

  it("retracts a goal after a typed VAR overturn", () => {
    const events = fixture("normal-goal.ndjson");
    const goal = structuredClone(events[1]) as { event: Record<string, unknown>; proof: Record<string, unknown> };
    const overturned = structuredClone(goal);
    overturned.event.action = "var_end";
    overturned.event.id = 3;
    overturned.event.seq = 42;
    overturned.event.ts = 1783706520000;
    overturned.event.dataSoccer = { Type: "Goal", Outcome: "Overturned", Participant: 1001 };
    const report = replay([...events, overturned]);

    expect(report.receipts.at(-1)).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["VAR_GOAL_OVERTURNED"],
    });
    expect(report.outputs.find((output) => output.kind === "goal-observation")?.status).toBe("retracted");
  });

  it("escalates an amendment whose target cannot be identified", () => {
    const [baseline] = fixture("normal-goal.ndjson");
    const amend = structuredClone(baseline) as { event: Record<string, unknown> };
    amend.event.id = 9;
    amend.event.seq = 41;
    amend.event.ts = 1783706460000;
    amend.event.action = "Action Amend";
    amend.event.dataSoccer = {};
    const report = replay([baseline, amend]);

    expect(report.receipts.at(-1)).toMatchObject({
      decision: "ESCALATE_FOR_REVIEW",
      reasonCodes: ["AMEND_TARGET_UNKNOWN"],
    });
  });

  it("escalates rather than guessing when an amendment matches multiple events", () => {
    const events = fixture("normal-goal.ndjson");
    const firstGoal = structuredClone(events[1]) as { event: Record<string, unknown> };
    const secondGoal = structuredClone(firstGoal);
    secondGoal.event.id = 3;
    secondGoal.event.seq = 42;
    secondGoal.event.ts = 1783706520000;
    const amend = structuredClone(secondGoal);
    amend.event.id = 4;
    amend.event.seq = 43;
    amend.event.ts = 1783706580000;
    amend.event.action = "Action Amend";
    amend.event.dataSoccer = {
      Previous: { Action: "goal", Participant: 1001, Minutes: 64 },
      New: { Action: "comment", Participant: 1001, Minutes: 64 },
    };

    const report = replay([events[0], firstGoal, secondGoal, amend]);
    expect(report.receipts.at(-1)).toMatchObject({
      decision: "ESCALATE_FOR_REVIEW",
      reasonCodes: ["AMEND_TARGET_UNKNOWN"],
    });
    expect(report.outputs.filter((output) => output.kind === "goal-observation")).toHaveLength(2);
    expect(report.outputs.every((output) => output.status === "active")).toBe(true);
  });

  it("produces the same fingerprint for the same ordered inputs", () => {
    const inputs = fixture("correction-goal.ndjson");
    expect(replay(inputs).reportFingerprint).toBe(replay(inputs).reportFingerprint);
  });

  it("detects a stale checksum after an artifact is modified", () => {
    const report = replay(fixture("normal-goal.ndjson"));
    expect(verifyReport(report).valid).toBe(true);

    const tampered = structuredClone(report);
    tampered.counts.accepted = 999;
    expect(verifyReport(tampered).valid).toBe(false);
  });

  it.each(REPORT_UNKNOWN_FIELD_CASES)(
    "rejects an unbound field at $label before report checksumming",
    ({ inject }) => {
      const report = replay(fixture("correction-goal.ndjson"));
      inject(report as unknown as MutablePersistedReport);

      expect(() => verifyReport(report)).toThrow();
    },
  );

  it("rejects source events missing required TxLINE identity fields", () => {
    expect(() => replay([{ source: "synthetic", event: { fixtureId: 1 } }])).toThrow();
  });
});
