import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256Text } from "./canonical.js";
import type { MatchFlightReport } from "./contracts.js";
import { replay } from "./engine.js";
import {
  projectPredictionResolution,
  type PredictionResolutionProjection,
} from "./prediction-resolution.js";
import {
  STATIC_DEMO_FRAME_ORDER,
  sealStaticDemoSequence,
  type StaticDemoSequence,
  type StaticDemoSequenceBody,
} from "./static-demo-contract.js";
import { parseNdjson } from "./storage.js";

export type StaticDemoFrame = StaticDemoSequence["frames"][number];
export type StaticDemoHealth = StaticDemoFrame["health"];

const stories = {
  AGENT_OBSERVED: {
    step: 1,
    label: "Agent observed",
    title: "A revision-specific source event enters persistent state.",
    caption: "Synthetic TxLINE-shaped evidence supports an apparent goal observation.",
    announcement: "Scene 1 of 4. Agent observed provisional source evidence.",
  },
  AGENT_INFERRED: {
    step: 2,
    label: "Agent inferred",
    title: "Three agent conclusions now depend on that evidence.",
    caption: "Two direct outputs and one transitive rollup remain provisional and inspectable.",
    announcement: "Scene 2 of 4. Three dependent agent outputs are active.",
  },
  SOURCE_CORRECTED: {
    step: 3,
    label: "Source corrected",
    title: "The source amends the apparent goal without rewriting history.",
    caption: "The correction names the superseded revision and emits AMEND_TARGET_FOUND.",
    announcement: "Scene 3 of 4. The source corrected the provisional goal evidence.",
  },
  MATCHFLIGHT_RETRACTED: {
    step: 4,
    label: "MatchFlight retracted",
    title: "Every direct and transitive conclusion is withdrawn.",
    caption: "The invalidation lineage survives; the dependent conclusions do not.",
    announcement: "Scene 4 of 4. Three dependent agent outputs were retracted.",
  },
} as const;

const authority = {
  scope: "data_use_only",
  financialAuthority: false,
  canTrade: false,
  canSign: false,
  canSettle: false,
  canVerifySettlement: false,
} as const;

function compareText(left: string, right: string): number {
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function serializeFixture(inputs: readonly unknown[]): string {
  const lines = inputs.map((input) => {
    const line = JSON.stringify(input);
    if (line === undefined) {
      throw new TypeError("static demo inputs must be JSON serializable");
    }
    return line;
  });
  return `${lines.join("\n")}\n`;
}

function withOneTrailingNewline(input: string): string {
  return `${input.replace(/[\r\n]+$/u, "")}\n`;
}

function firstInputCountWithStatus(
  inputs: readonly unknown[],
  status: PredictionResolutionProjection["resolution"]["status"],
): number {
  for (let inputCount = 1; inputCount <= inputs.length; inputCount += 1) {
    const report = replay(inputs.slice(0, inputCount));
    if (projectPredictionResolution(report).resolution.status === status) {
      return inputCount;
    }
  }
  throw new Error(
    status === "PROVISIONAL_YES"
      ? "static demo inputs do not contain provisional goal evidence"
      : "static demo inputs do not withdraw the provisional goal after correction",
  );
}

function health(report: MatchFlightReport): StaticDemoHealth {
  return {
    status: "ok",
    mode: "static-replay",
    scope: "data_use_only",
    financialAuthority: false,
    inputCount: report.inputCount,
    reportFingerprint: report.reportFingerprint,
    replayError: null,
  };
}

function lineage(report: MatchFlightReport): StaticDemoFrame["lineage"] {
  const initialSourceIdentity = report.outputs
    .find((output) => output.kind === "goal-observation")
    ?.dependencies[0];
  if (!initialSourceIdentity) {
    throw new Error("static demo report does not contain initial goal evidence");
  }

  const correctionReceipt = report.receipts.find(
    (receipt) =>
      receipt.decision === "RETRACT_DEPENDENTS" &&
      receipt.supersedesSourceIdentity === initialSourceIdentity,
  );
  const sourceEdges = report.outputs
    .flatMap((output) =>
      output.dependencies.map((sourceIdentity) => ({
        sourceIdentity,
        outputId: output.outputId,
      })),
    )
    .sort((left, right) =>
      compareText(left.sourceIdentity, right.sourceIdentity) ||
      compareText(left.outputId, right.outputId),
    );
  const parentEdges = report.outputs
    .flatMap((output) =>
      output.parentOutputIds.map((parentOutputId) => ({
        parentOutputId,
        outputId: output.outputId,
      })),
    )
    .sort((left, right) =>
      compareText(left.parentOutputId, right.parentOutputId) ||
      compareText(left.outputId, right.outputId),
    );
  const externalOutputs = report.outputs.filter(
    (output) => output.origin === "external-agent",
  );

  return {
    initialSourceIdentity,
    correctionSourceIdentity: correctionReceipt?.sourceReference.identity ?? null,
    correctionReceiptId: correctionReceipt?.receiptId ?? null,
    correctionReasonCodes: [...(correctionReceipt?.reasonCodes ?? [])].sort(compareText),
    sourceEdges,
    parentEdges,
    externalOutputIds: externalOutputs
      .map((output) => output.outputId)
      .sort(compareText),
    retractedExternalOutputIds: externalOutputs
      .filter((output) => output.status === "retracted")
      .map((output) => output.outputId)
      .sort(compareText),
  };
}

function frame(
  sceneId: (typeof STATIC_DEMO_FRAME_ORDER)[number],
  report: MatchFlightReport,
): StaticDemoFrame {
  return {
    sceneId,
    story: stories[sceneId],
    health: health(report),
    report,
    resolution: projectPredictionResolution(report),
    lineage: lineage(report),
  };
}

function buildStaticDemoSequenceWithFixture(
  inputs: readonly unknown[],
  fixtureText: string,
): StaticDemoSequence {
  const goalInputCount = firstInputCountWithStatus(inputs, "PROVISIONAL_YES");
  const correctionInputCount = firstInputCountWithStatus(
    inputs,
    "WITHDRAWN_AFTER_CORRECTION",
  );

  const observedReport = replay(inputs.slice(0, goalInputCount));
  const inferredReport = replay(inputs.slice(0, correctionInputCount - 1));
  const correctedReport = replay(inputs.slice(0, correctionInputCount));
  const externalOutputCount = inferredReport.outputs.filter(
    (output) => output.origin === "external-agent",
  ).length;
  if (externalOutputCount !== 3) {
    throw new Error(
      `static demo inputs must contain exactly three external outputs before correction; found ${externalOutputCount}`,
    );
  }

  const body: StaticDemoSequenceBody = {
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
    authority,
    frames: [
      frame("AGENT_OBSERVED", observedReport),
      frame("AGENT_INFERRED", inferredReport),
      frame("SOURCE_CORRECTED", correctedReport),
      frame("MATCHFLIGHT_RETRACTED", correctedReport),
    ],
  };

  return sealStaticDemoSequence(body);
}

export function buildStaticDemoSequence(
  inputs: readonly unknown[],
): StaticDemoSequence {
  return buildStaticDemoSequenceWithFixture(inputs, serializeFixture(inputs));
}

function prettyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export async function writeStaticDemoBundle(
  inputPath: string,
  outputDirectory: string,
): Promise<void> {
  const fixtureText = withOneTrailingNewline(await readFile(inputPath, "utf8"));
  const inputs = parseNdjson(fixtureText);
  const sequence = buildStaticDemoSequenceWithFixture(inputs, fixtureText);
  const sequenceText = prettyJson(sequence);
  const finalReport = sequence.frames[3].report;
  const correctionReceiptId = sequence.frames[3].lineage.correctionReceiptId;
  const correctionReceipt = finalReport.receipts.find(
    (receipt) => receipt.receiptId === correctionReceiptId,
  );
  if (!correctionReceipt) {
    throw new Error("static demo final report does not contain a correction receipt");
  }

  const artifactDirectory = join(outputDirectory, "artifacts");
  const fixtureDirectory = join(outputDirectory, "fixtures");
  await Promise.all([
    mkdir(outputDirectory, { recursive: true }),
    mkdir(artifactDirectory, { recursive: true }),
    mkdir(fixtureDirectory, { recursive: true }),
  ]);
  await Promise.all([
    writeFile(join(outputDirectory, "demo-sequence.json"), sequenceText, "utf8"),
    writeFile(
      join(outputDirectory, "demo-sequence.json.sha256"),
      `${sha256Text(sequenceText)}  demo-sequence.json\n`,
      "utf8",
    ),
    writeFile(
      join(artifactDirectory, "correction-report.json"),
      prettyJson(finalReport),
      "utf8",
    ),
    writeFile(
      join(artifactDirectory, "correction-receipt.json"),
      prettyJson(correctionReceipt),
      "utf8",
    ),
    writeFile(
      join(fixtureDirectory, "correction-goal.ndjson"),
      fixtureText,
      "utf8",
    ),
  ]);
}
