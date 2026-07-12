import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PredictionResolutionProjectionSchema,
  STATIC_DEMO_FRAME_ORDER,
  StaticDemoSequenceSchema,
  projectPredictionResolution,
  replay,
  sealStaticDemoSequence,
  sha256Text,
  verifyReport,
  verifyStaticDemoSequence,
  type MatchFlightReport,
  type StaticDemoSequenceBody,
} from "../src/index.js";
import { parseNdjson } from "../src/storage.js";
import {
  REPORT_UNKNOWN_FIELD_CASES,
  type MutablePersistedReport,
} from "./report-unknown-field-cases.js";

const fixtureText = readFileSync(
  new URL("../fixtures/correction-goal.ndjson", import.meta.url),
  "utf8",
);

function health(report: MatchFlightReport) {
  return {
    status: "ok" as const,
    mode: "static-replay" as const,
    scope: "data_use_only" as const,
    financialAuthority: false as const,
    inputCount: report.inputCount,
    reportFingerprint: report.reportFingerprint,
    replayError: null,
  };
}

function lineage(report: MatchFlightReport) {
  const initialSourceIdentity = report.outputs
    .find((output) => output.kind === "goal-observation")
    ?.dependencies[0];
  const correctionReceipt = report.receipts.find(
    (receipt) => receipt.decision === "RETRACT_DEPENDENTS",
  );
  if (!initialSourceIdentity) {
    throw new Error("test fixture did not produce initial goal evidence");
  }

  return {
    initialSourceIdentity,
    correctionSourceIdentity: correctionReceipt?.sourceReference.identity ?? null,
    correctionReceiptId: correctionReceipt?.receiptId ?? null,
    correctionReasonCodes: correctionReceipt?.reasonCodes ?? [],
    sourceEdges: report.outputs.flatMap((output) =>
      output.dependencies.map((sourceIdentity) => ({
        sourceIdentity,
        outputId: output.outputId,
      })),
    ),
    parentEdges: report.outputs.flatMap((output) =>
      output.parentOutputIds.map((parentOutputId) => ({
        parentOutputId,
        outputId: output.outputId,
      })),
    ),
    externalOutputIds: report.outputs
      .filter((output) => output.origin === "external-agent")
      .map((output) => output.outputId),
    retractedExternalOutputIds: report.outputs
      .filter(
        (output) => output.origin === "external-agent" && output.status === "retracted",
      )
      .map((output) => output.outputId),
  };
}

function contractBody(): StaticDemoSequenceBody {
  const inputs = parseNdjson(fixtureText);
  const observedReport = replay(inputs.slice(0, 2));
  const inferredReport = replay(inputs.slice(0, 5));
  const finalReport = replay(inputs);

  return {
    formatVersion: "matchflight-static-demo/v2",
    intervalMs: 4_500,
    synthetic: true,
    frameOrder: [...STATIC_DEMO_FRAME_ORDER],
    fixture: {
      href: "./fixtures/correction-goal.ndjson",
      sha256: sha256Text(fixtureText),
    },
    report: {
      href: "./artifacts/correction-report.json",
      receiptHref: "./artifacts/correction-receipt.json",
    },
    authority: {
      scope: "data_use_only",
      financialAuthority: false,
      canTrade: false,
      canSign: false,
      canSettle: false,
      canVerifySettlement: false,
    },
    frames: [
      {
        sceneId: "AGENT_OBSERVED",
        story: {
          step: 1,
          label: "Observed",
          title: "Agent observed provisional goal evidence",
          caption: "The source event is accepted only as provisional data.",
          announcement: "Agent observed provisional goal evidence.",
        },
        health: health(observedReport),
        report: observedReport,
        resolution: projectPredictionResolution(observedReport),
        lineage: lineage(observedReport),
      },
      {
        sceneId: "AGENT_INFERRED",
        story: {
          step: 2,
          label: "Inferred",
          title: "Agents produced dependent outputs",
          caption: "The outputs retain explicit source and parent dependencies.",
          announcement: "Agents produced dependent outputs.",
        },
        health: health(inferredReport),
        report: inferredReport,
        resolution: projectPredictionResolution(inferredReport),
        lineage: lineage(inferredReport),
      },
      {
        sceneId: "SOURCE_CORRECTED",
        story: {
          step: 3,
          label: "Corrected",
          title: "The source corrected the goal event",
          caption: "The correction supersedes the original source identity.",
          announcement: "The source corrected the goal event.",
        },
        health: health(finalReport),
        report: finalReport,
        resolution: projectPredictionResolution(finalReport),
        lineage: lineage(finalReport),
      },
      {
        sceneId: "MATCHFLIGHT_RETRACTED",
        story: {
          step: 4,
          label: "Retracted",
          title: "MatchFlight retracted dependent outputs",
          caption: "Retraction follows the deterministic evidence lineage.",
          announcement: "MatchFlight retracted dependent outputs.",
        },
        health: health(finalReport),
        report: finalReport,
        resolution: projectPredictionResolution(finalReport),
        lineage: lineage(finalReport),
      },
    ],
  };
}

describe("static demo integrity", () => {
  it("seals and verifies the exact v2 contract with reproducibility-only integrity", () => {
    const sequence = sealStaticDemoSequence(contractBody());
    expect(verifyStaticDemoSequence(sequence)).toMatchObject({ valid: true });

    expect(sequence.formatVersion).toBe("matchflight-static-demo/v2");
    expect(sequence.integrity.authenticates).toBe(false);
    for (const frame of sequence.frames) {
      expect(verifyReport(frame.report)).toMatchObject({ valid: true });
      expect(PredictionResolutionProjectionSchema.parse(frame.resolution)).toEqual(
        frame.resolution,
      );
    }
  });

  it("rejects reordered frames and unknown top-level fields", () => {
    const sequence = sealStaticDemoSequence(contractBody());
    const reordered = structuredClone(sequence);
    reordered.frames.reverse();
    expect(() => StaticDemoSequenceSchema.parse(reordered)).toThrow();

    expect(() =>
      StaticDemoSequenceSchema.parse({ ...sequence, unexpected: true }),
    ).toThrow();
  });

  it("rejects authority, nested report, and checksum tampering", () => {
    const sequence = sealStaticDemoSequence(contractBody());

    const authorityTamper = structuredClone(sequence) as unknown as {
      authority: { canSign: boolean };
    };
    authorityTamper.authority.canSign = true;
    expect(verifyStaticDemoSequence(authorityTamper)).toMatchObject({ valid: false });

    const reportTamper = structuredClone(sequence);
    reportTamper.frames[1].report.counts.accepted = 999;
    expect(verifyStaticDemoSequence(reportTamper)).toMatchObject({ valid: false });

    const checksumTamper = structuredClone(sequence);
    checksumTamper.integrity.checksum = "0".repeat(64);
    expect(verifyStaticDemoSequence(checksumTamper)).toMatchObject({ valid: false });
  });

  it.each(REPORT_UNKNOWN_FIELD_CASES)(
    "rejects an unbound $label field inside a v2 frame report",
    ({ inject }) => {
      const sequence = sealStaticDemoSequence(contractBody());
      const tampered = structuredClone(sequence);
      inject(tampered.frames[1].report as unknown as MutablePersistedReport);

      expect(verifyStaticDemoSequence(tampered)).toMatchObject({ valid: false });
    },
  );
});
