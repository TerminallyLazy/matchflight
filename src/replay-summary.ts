import type { MatchFlightReport } from "./contracts.js";
import { projectPredictionResolution } from "./prediction-resolution.js";

export interface ReplaySummary {
  resolutionPath: string;
  retractedAgentOutputCount: number;
  reportFingerprint: string;
  output: string;
}

export function createReplaySummary(
  report: MatchFlightReport,
  output: string,
): ReplaySummary {
  const projection = projectPredictionResolution(report);
  const status = projection.resolution.status;
  return {
    resolutionPath: status === "WITHDRAWN_AFTER_CORRECTION"
      ? "PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION"
      : status,
    retractedAgentOutputCount: report.outputs.filter(
      (candidate) =>
        candidate.origin === "external-agent" && candidate.status === "retracted",
    ).length,
    reportFingerprint: report.reportFingerprint,
    output,
  };
}

export function formatReplaySummary(summary: ReplaySummary): string {
  const noun = summary.retractedAgentOutputCount === 1 ? "output" : "outputs";
  return [
    summary.resolutionPath,
    `${summary.retractedAgentOutputCount} dependent agent ${noun} retracted`,
    `reportFingerprint ${summary.reportFingerprint}`,
    `output ${summary.output}`,
  ].join("\n");
}
