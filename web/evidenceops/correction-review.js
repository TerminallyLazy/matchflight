function retractedOutputs(result) {
  const byId = new Map(result.outputs.map((output) => [output.outputId, output]));
  return result.outcome.retractedOutputIds.map((outputId) => {
    const output = byId.get(outputId);
    if (!output || output.status !== "retracted") {
      throw new TypeError(`Missing retracted output: ${outputId}`);
    }
    return output;
  });
}

const DEMO_ARTIFACTS = Object.freeze([
  Object.freeze({
    outputId: "renewal-email",
    label: "Customer renewal email",
    stale: "Your 15% loyalty discount brings the $1,200 annual plan to $1,020.",
    corrected: "Your 10% loyalty discount brings the $1,200 annual plan to $1,080.",
  }),
  Object.freeze({
    outputId: "account-note",
    label: "CRM account note",
    stale: "Renewal offer sent at $1,020 after a 15% discount.",
    corrected: "Renewal offer corrected to $1,080 after a 10% discount.",
  }),
  Object.freeze({
    outputId: "forecast-rollup",
    label: "Revenue forecast",
    stale: "Expected renewal value: $1,020.",
    corrected: "Expected renewal value: $1,080.",
  }),
]);

export function demoRemediationArtifacts(request, result) {
  const isRenewalDemo =
    request?.workflowName === "Customer renewal quote" &&
    request?.sourceKey === "pricing-policy" &&
    request?.originalSource === "Annual plan: $1,200. Renewal discount: 15%." &&
    request?.correctedSource === "Annual plan: $1,200. Renewal discount: 10%.";
  if (!isRenewalDemo) return [];

  const retracted = new Set(retractedOutputs(result).map(({ outputId }) => outputId));
  return DEMO_ARTIFACTS
    .filter(({ outputId }) => retracted.has(outputId))
    .map((artifact) => ({ ...artifact }));
}

export function verifiedDemoArtifactIds(artifacts, currentContentById) {
  if (!Array.isArray(artifacts) || !(currentContentById instanceof Map)) {
    throw new TypeError("Demo artifact verification requires artifacts and current content");
  }
  return artifacts
    .filter(({ outputId, corrected }) => currentContentById.get(outputId) === corrected)
    .map(({ outputId }) => outputId);
}

export function correctionQueueItems(result) {
  return retractedOutputs(result).map(({ outputId, kind, summary }) => ({
    outputId,
    kind,
    summary,
  }));
}

export function createCorrectionCloseoutRecord(
  result,
  confirmedOutputIds,
  recordedAt,
  reviewMode = "operator_attestation",
) {
  const expected = retractedOutputs(result).map(({ outputId }) => outputId);
  const confirmed = [...confirmedOutputIds];
  if (
    confirmed.length !== expected.length ||
    new Set(confirmed).size !== confirmed.length ||
    expected.some((outputId) => !confirmed.includes(outputId))
  ) {
    throw new TypeError("Every retracted output must be confirmed exactly once");
  }
  const parsedRecordedAt = new Date(recordedAt);
  if (
    Number.isNaN(parsedRecordedAt.getTime()) ||
    parsedRecordedAt.toISOString() !== recordedAt
  ) {
    throw new TypeError("recordedAt must be an ISO timestamp");
  }
  if (reviewMode !== "operator_attestation" && reviewMode !== "internal_demo_sandbox") {
    throw new TypeError("Unsupported correction closeout mode");
  }

  const isDemo = reviewMode === "internal_demo_sandbox";

  return {
    formatVersion: "evidenceops-closeout/v1",
    runId: result.runId,
    receiptId: result.receipt.receiptId,
    recordedAt,
    review: {
      status: isDemo
        ? "demo_sandbox_remediated"
        : "human_attested_remediated",
      environment: reviewMode,
      outputIds: expected,
    },
    evidence: isDemo
      ? {
          artifactSet: "renewal-correction-v1",
          verification: "exact_demo_preset_match",
          syntheticArtifacts: true,
          customerPilot: false,
        }
      : {
          verification: "operator_attestation",
        },
    boundary: {
      attestationSource: "operator",
      externalSystemsModifiedByMatchFlight: false,
      externalChangesVerifiedByMatchFlight: false,
      financialAuthority: false,
    },
  };
}
