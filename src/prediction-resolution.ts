import { z } from "zod";
import type { MatchFlightReport } from "./contracts.js";

const NullableNonNegativeInteger = z.number().int().nonnegative().nullable();

export const PredictionResolutionProjectionSchema = z.object({
  formatVersion: z.literal("prediction-resolution/v1"),
  market: z.object({
    marketId: z.string().min(1),
    question: z.string().min(1),
    displayQuestion: z.string().min(1),
    fixtureId: NullableNonNegativeInteger,
    participantId: NullableNonNegativeInteger,
    observedMinute: NullableNonNegativeInteger,
  }).strict(),
  resolution: z.object({
    status: z.enum([
      "WAITING_FOR_EVIDENCE",
      "PROVISIONAL_YES",
      "WITHDRAWN_AFTER_CORRECTION",
    ]),
    provisionalOutcome: z.literal("YES").nullable(),
    finalOutcome: z.null(),
    rationale: z.string().min(1),
  }).strict(),
  evidence: z.object({
    initialSourceIdentity: z.string().min(1).nullable(),
    correctionSourceIdentity: z.string().min(1).nullable(),
    reportFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    proofStatus: z.enum(["not-requested", "shape-valid", "failed"]),
    proofNetwork: z.enum(["mainnet", "devnet", "synthetic"]).nullable(),
    retractedOutputIds: z.array(z.string().min(1)),
  }).strict(),
  source: z.object({
    mode: z.enum(["empty", "synthetic-fixture", "txline-live", "txline-historical"]),
    provider: z.literal("txline"),
    endpoints: z.object({
      stream: z.literal("/api/scores/stream"),
      historical: z.literal("/api/scores/historical/{fixtureId}"),
      proofValidation: z.literal("/api/scores/stat-validation"),
    }).strict(),
  }).strict(),
  authority: z.object({
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
    canTrade: z.literal(false),
    canSign: z.literal(false),
    canSettle: z.literal(false),
    canVerifySettlement: z.literal(false),
  }).strict(),
}).strict();

export type PredictionResolutionProjection = z.infer<
  typeof PredictionResolutionProjectionSchema
>;

function validateProjection(
  value: PredictionResolutionProjection,
): PredictionResolutionProjection {
  return PredictionResolutionProjectionSchema.parse(value);
}

export function projectPredictionResolution(
  report: MatchFlightReport,
): PredictionResolutionProjection {
  const goalOutput = report.outputs.find((output) => output.kind === "goal-observation");
  const summaryMatch = goalOutput?.summary.match(
    /^Goal observed for participant (\d+) at minute (\d+)\.$/,
  );
  const initialSourceIdentity = goalOutput?.dependencies[0];
  if (!goalOutput) {
    const sourceReceipt = report.receipts[0];
    if (!sourceReceipt) {
      return validateProjection({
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
    }
    const fixtureId = sourceReceipt.sourceReference.fixtureId;
    return validateProjection({
      formatVersion: "prediction-resolution/v1",
      market: {
        marketId: `txline:fixture:${fixtureId}:goal-credit:pending`,
        question: `Waiting for a goal observation for fixture ${fixtureId}.`,
        displayQuestion: fixtureId === 2_607_002
          ? "Waiting for the Northstar XI match evidence."
          : `Waiting for fixture ${fixtureId} match evidence.`,
        fixtureId,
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
        proofStatus: sourceReceipt.proofStatus,
        proofNetwork: sourceReceipt.proof.network ?? null,
        retractedOutputIds: [],
      },
      source: {
        mode: sourceReceipt.source === "synthetic"
          ? "synthetic-fixture"
          : sourceReceipt.source,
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
  }
  if (!summaryMatch || !initialSourceIdentity) {
    throw new Error("report does not contain a participant goal observation");
  }

  const initialReceipt = report.receipts.find(
    (receipt) => receipt.sourceReference.identity === initialSourceIdentity,
  );
  if (!initialReceipt || initialReceipt.decision !== "ACCEPT_AS_PROVISIONAL") {
    throw new Error("goal observation does not reference accepted provisional evidence");
  }

  const participantId = Number(summaryMatch[1]);
  const observedMinute = Number(summaryMatch[2]);
  const fixtureId = initialReceipt.sourceReference.fixtureId;
  const correctionReceipt = report.receipts.find(
    (receipt) =>
      receipt.decision === "RETRACT_DEPENDENTS" &&
      receipt.supersedesSourceIdentity === initialSourceIdentity,
  );
  const withdrawn = correctionReceipt !== undefined;

  return validateProjection({
    formatVersion: "prediction-resolution/v1",
    market: {
      marketId: `txline:fixture:${fixtureId}:participant:${participantId}:goal-credit`,
      question: `Was participant ${participantId} credited with a goal?`,
      displayQuestion: fixtureId === 2_607_002 && participantId === 1_001
        ? "Did Northstar XI score the recorded goal?"
        : `Was participant ${participantId} credited with a goal?`,
      fixtureId,
      participantId,
      observedMinute,
    },
    resolution: {
      status: withdrawn ? "WITHDRAWN_AFTER_CORRECTION" : "PROVISIONAL_YES",
      provisionalOutcome: "YES",
      finalOutcome: null,
      rationale: withdrawn
        ? "The source goal was superseded by a correction, so the provisional YES is withdrawn without asserting a settlement outcome."
        : "Goal evidence is accepted provisionally; no final settlement outcome is asserted.",
    },
    evidence: {
      initialSourceIdentity,
      correctionSourceIdentity: correctionReceipt?.sourceReference.identity ?? null,
      reportFingerprint: report.reportFingerprint,
      proofStatus: initialReceipt.proofStatus,
      proofNetwork: initialReceipt.proof.network ?? null,
      retractedOutputIds: correctionReceipt?.retractedOutputIds ?? [],
    },
    source: {
      mode: initialReceipt.source === "synthetic"
        ? "synthetic-fixture"
        : initialReceipt.source,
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
}
