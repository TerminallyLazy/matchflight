import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { projectPredictionResolution, replay } from "../src/index.js";
import { parseNdjson } from "../src/storage.js";

function correctionFixture(): unknown[] {
  return parseNdjson(
    readFileSync(
      new URL("../fixtures/correction-goal.ndjson", import.meta.url),
      "utf8",
    ),
  );
}

describe("projectPredictionResolution", () => {
  it("waits without inventing fixture or proof metadata before replay starts", () => {
    const report = replay([]);

    expect(projectPredictionResolution(report)).toEqual({
      formatVersion: "prediction-resolution/v1",
      market: {
        marketId: "txline:fixture:pending:goal-credit:pending",
        question: "Waiting for TxLINE fixture evidence.",
        displayQuestion: "Waiting for TxLINE fixture evidence.",
        fixtureId: null,
        participantId: null,
        observedMinute: null,
      },
      resolution: {
        status: "WAITING_FOR_EVIDENCE",
        provisionalOutcome: null,
        finalOutcome: null,
        rationale: "No source evidence has been observed, so no outcome candidate is asserted.",
      },
      evidence: {
        initialSourceIdentity: null,
        correctionSourceIdentity: null,
        reportFingerprint: report.reportFingerprint,
        proofStatus: "not-requested",
        proofNetwork: null,
        retractedOutputIds: [],
      },
      source: {
        mode: "empty",
        provider: "txline",
        endpoints: {
          stream: "/api/scores/stream",
          historical: "/api/scores/historical/{fixtureId}",
          proofValidation: "/api/scores/stat-validation",
        },
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canTrade: false,
        canSign: false,
        canSettle: false,
        canVerifySettlement: false,
      },
    });
  });

  it("waits without asserting an outcome before goal evidence arrives", () => {
    const report = replay(correctionFixture().slice(0, 1));

    expect(projectPredictionResolution(report)).toEqual({
      formatVersion: "prediction-resolution/v1",
      market: {
        marketId: "txline:fixture:2607002:goal-credit:pending",
        question: "Waiting for a goal observation for fixture 2607002.",
        displayQuestion: "Waiting for the Northstar XI match evidence.",
        fixtureId: 2607002,
        participantId: null,
        observedMinute: null,
      },
      resolution: {
        status: "WAITING_FOR_EVIDENCE",
        provisionalOutcome: null,
        finalOutcome: null,
        rationale: "No goal evidence has been observed, so no outcome candidate is asserted.",
      },
      evidence: {
        initialSourceIdentity: null,
        correctionSourceIdentity: null,
        reportFingerprint: report.reportFingerprint,
        proofStatus: "shape-valid",
        proofNetwork: "synthetic",
        retractedOutputIds: [],
      },
      source: {
        mode: "synthetic-fixture",
        provider: "txline",
        endpoints: {
          stream: "/api/scores/stream",
          historical: "/api/scores/historical/{fixtureId}",
          proofValidation: "/api/scores/stat-validation",
        },
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canTrade: false,
        canSign: false,
        canSettle: false,
        canVerifySettlement: false,
      },
    });
  });

  it("projects a proof-shaped goal as a provisional YES without financial authority", () => {
    const report = replay(correctionFixture().slice(0, 2));
    const initialReceipt = report.receipts[1]!;

    expect(projectPredictionResolution(report)).toEqual({
      formatVersion: "prediction-resolution/v1",
      market: {
        marketId: "txline:fixture:2607002:participant:1001:goal-credit",
        question: "Was participant 1001 credited with a goal?",
        displayQuestion: "Did Northstar XI score the recorded goal?",
        fixtureId: 2607002,
        participantId: 1001,
        observedMinute: 64,
      },
      resolution: {
        status: "PROVISIONAL_YES",
        provisionalOutcome: "YES",
        finalOutcome: null,
        rationale: "Goal evidence is accepted provisionally; no final settlement outcome is asserted.",
      },
      evidence: {
        initialSourceIdentity: "2607002:92:101",
        correctionSourceIdentity: null,
        reportFingerprint: report.reportFingerprint,
        proofStatus: "shape-valid",
        proofNetwork: "synthetic",
        retractedOutputIds: [],
      },
      source: {
        mode: "synthetic-fixture",
        provider: "txline",
        endpoints: {
          stream: "/api/scores/stream",
          historical: "/api/scores/historical/{fixtureId}",
          proofValidation: "/api/scores/stat-validation",
        },
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canTrade: false,
        canSign: false,
        canSettle: false,
        canVerifySettlement: false,
      },
    });
    expect(initialReceipt.decision).toBe("ACCEPT_AS_PROVISIONAL");
  });

  it("withdraws the provisional YES after Action Amend retracts its evidence", () => {
    const report = replay(correctionFixture());

    expect(projectPredictionResolution(report)).toMatchObject({
      market: {
        marketId: "txline:fixture:2607002:participant:1001:goal-credit",
        question: "Was participant 1001 credited with a goal?",
        displayQuestion: "Did Northstar XI score the recorded goal?",
      },
      resolution: {
        status: "WITHDRAWN_AFTER_CORRECTION",
        provisionalOutcome: "YES",
        finalOutcome: null,
        rationale: "The source goal was superseded by a correction, so the provisional YES is withdrawn without asserting a settlement outcome.",
      },
      evidence: {
        initialSourceIdentity: "2607002:92:101",
        correctionSourceIdentity: "2607002:92:102",
        reportFingerprint: report.reportFingerprint,
        proofStatus: "shape-valid",
        proofNetwork: "synthetic",
        retractedOutputIds: expect.arrayContaining([
          "agent-a.goal-alert",
          "agent-b.market-note",
          "agent-c.rollup",
        ]),
      },
      authority: {
        scope: "data_use_only",
        financialAuthority: false,
        canTrade: false,
        canSign: false,
        canSettle: false,
        canVerifySettlement: false,
      },
    });
  });
});
