import { resolve } from "node:path";
import { MatchFlightEngine, verifyReport } from "./engine.js";
import { readNdjson, writeReport } from "./storage.js";

const scenarios = [
  ["normal-goal", "normal-goal.ndjson"],
  ["goal-correction", "correction-goal.ndjson"],
  ["sequence-gap", "sequence-gap.ndjson"],
  ["sequence-recovery", "sequence-recovery.ndjson"],
  ["proof-failure", "proof-failure.ndjson"],
] as const;

const summary: Array<Record<string, unknown>> = [];
for (const [name, fixture] of scenarios) {
  const report = new MatchFlightEngine().ingestMany(
    await readNdjson(resolve("fixtures", fixture)),
  );
  const output = resolve("artifacts", `${name}-report.json`);
  await writeReport(output, report);
  summary.push({
    scenario: name,
    inputCount: report.inputCount,
    counts: report.counts,
    fingerprint: report.reportFingerprint,
    output,
  });
}

const correction = new MatchFlightEngine().ingestMany(
  await readNdjson(resolve("fixtures", "correction-goal.ndjson")),
);
const staleChecksum = structuredClone(correction);
staleChecksum.counts.retracted = 0;
const staleChecksumResult = verifyReport(staleChecksum);

console.log(JSON.stringify({
  scenarios: summary,
  checksumDemonstration: {
    modifiedField: "counts.retracted",
    validAfterModificationWithoutRecalculation: staleChecksumResult.valid,
    note: "This is an unkeyed reproducibility checksum, not a signature or proof of authorship.",
  },
  boundary: {
    scope: "data_use_only",
    financialAuthority: false,
    walletOperations: false,
  },
}, null, 2));
