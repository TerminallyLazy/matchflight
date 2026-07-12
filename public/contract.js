const FORMAT_VERSION = "matchflight-static-demo/v2";
const FRAME_ORDER = [
  "AGENT_OBSERVED",
  "AGENT_INFERRED",
  "SOURCE_CORRECTED",
  "MATCHFLIGHT_RETRACTED",
];
const HEX_SHA256 = /^[a-f0-9]{64}$/;
const PROOF_STATUSES = new Set(["not-requested", "shape-valid", "failed"]);
const PROOF_NETWORKS = new Set(["mainnet", "devnet", "synthetic"]);
const DECISIONS = new Set([
  "ACCEPT_AS_PROVISIONAL",
  "QUARANTINE",
  "RETRACT_DEPENDENTS",
  "ESCALATE_FOR_REVIEW",
]);
const REASON_CODES = new Set([
  "SOURCE_ACCEPTED",
  "PROOF_FAILED",
  "DUPLICATE_IDEMPOTENT",
  "DUPLICATE_CONFLICT",
  "SEQUENCE_GAP",
  "OUT_OF_ORDER",
  "REPEATED_PHASE_MARKER",
  "AMEND_TARGET_FOUND",
  "AMEND_TARGET_UNKNOWN",
  "VAR_GOAL_OVERTURNED",
  "VAR_TARGET_UNKNOWN",
]);

export class DemoContractError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "DemoContractError";
    this.code = code;
  }
}

export function canonicalJson(value) {
  function normalize(candidate) {
    if (
      candidate === null ||
      typeof candidate === "string" ||
      typeof candidate === "boolean"
    ) {
      return candidate;
    }
    if (typeof candidate === "number") {
      if (!Number.isFinite(candidate)) {
        throw new TypeError("Canonical JSON cannot encode non-finite numbers");
      }
      return candidate;
    }
    if (Array.isArray(candidate)) return candidate.map(normalize);
    if (typeof candidate === "object") {
      return Object.fromEntries(
        Object.keys(candidate).sort().flatMap((key) =>
          candidate[key] === undefined ? [] : [[key, normalize(candidate[key])]],
        ),
      );
    }
    throw new TypeError(`Canonical JSON cannot encode ${typeof candidate}`);
  }
  return JSON.stringify(normalize(value));
}

export async function sha256Text(value) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function fail(code, message) {
  throw new DemoContractError(code, message);
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function own(value, key) {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function requireObject(value, path) {
  if (!isRecord(value)) {
    fail("REQUIRED_FIELD_MISSING", `${path} must be an object`);
  }
  return value;
}

function requireArray(value, path) {
  if (!Array.isArray(value)) {
    fail("REQUIRED_FIELD_MISSING", `${path} must be an array`);
  }
  return value;
}

function requireFields(value, fields, path) {
  const object = requireObject(value, path);
  for (const field of fields) {
    if (!own(object, field) || object[field] === undefined) {
      fail("REQUIRED_FIELD_MISSING", `${path}.${field} is required`);
    }
  }
  return object;
}

function requireExactKeys(value, allowedFields, path) {
  const allowed = new Set(allowedFields);
  for (const field of Object.keys(value)) {
    if (!allowed.has(field)) {
      fail("REQUIRED_FIELD_MISSING", `${path}.${field} is not part of the contract`);
    }
  }
}

function requireNonEmptyString(value, path) {
  if (typeof value !== "string" || value.length === 0) {
    fail("REQUIRED_FIELD_MISSING", `${path} must be a non-empty string`);
  }
}

function requireNonNegativeInteger(value, path) {
  if (!Number.isInteger(value) || value < 0) {
    fail("REQUIRED_FIELD_MISSING", `${path} must be a non-negative integer`);
  }
}

function requireNullableNonNegativeInteger(value, path) {
  if (value !== null) requireNonNegativeInteger(value, path);
}

function requireLiteral(value, expected, path) {
  if (value !== expected) {
    fail("REQUIRED_FIELD_MISSING", `${path} has an invalid contract value`);
  }
}

function requireEnum(value, allowed, path) {
  if (!allowed.has(value)) {
    fail("REQUIRED_FIELD_MISSING", `${path} has an invalid contract value`);
  }
}

function validateVersionAndFrameOrder(input) {
  const sequence = requireObject(input, "sequence");
  if (!own(sequence, "formatVersion") || sequence.formatVersion === undefined) {
    fail("REQUIRED_FIELD_MISSING", "sequence.formatVersion is required");
  }
  if (sequence.formatVersion !== FORMAT_VERSION) {
    fail("UNSUPPORTED_VERSION", `Unsupported demo format: ${sequence.formatVersion}`);
  }
  if (!own(sequence, "frameOrder") || !own(sequence, "frames")) {
    fail("REQUIRED_FIELD_MISSING", "sequence frameOrder and frames are required");
  }

  const frameOrder = requireArray(sequence.frameOrder, "sequence.frameOrder");
  const frames = requireArray(sequence.frames, "sequence.frames");
  const sceneIds = frames.map((frame, index) => {
    const object = requireFields(frame, ["sceneId"], `sequence.frames[${index}]`);
    return object.sceneId;
  });
  const declaredOrderIsExact =
    frameOrder.length === FRAME_ORDER.length &&
    frameOrder.every((sceneId, index) => sceneId === FRAME_ORDER[index]);
  const frameOrderIsExact =
    frames.length === FRAME_ORDER.length &&
    sceneIds.every((sceneId, index) => sceneId === FRAME_ORDER[index]);
  const sceneIdsAreUnique = new Set(sceneIds).size === FRAME_ORDER.length;

  if (!declaredOrderIsExact || !frameOrderIsExact || !sceneIdsAreUnique) {
    fail(
      "FRAME_ORDER_INVALID",
      "The demo must contain the four unique v2 scenes in the declared order",
    );
  }
  return sequence;
}

function validateReportStructure(reportValue, path) {
  const reportFields = [
    "formatVersion",
    "ruleVersion",
    "scope",
    "financialAuthority",
    "generatedAt",
    "inputCount",
    "inputDigest",
    "counts",
    "receipts",
    "outputs",
    "reportFingerprint",
  ];
  const report = requireFields(reportValue, reportFields, path);
  requireExactKeys(report, reportFields, path);

  const counts = requireFields(
    report.counts,
    ["accepted", "quarantined", "retracted", "escalated"],
    `${path}.counts`,
  );
  requireExactKeys(
    counts,
    ["accepted", "quarantined", "retracted", "escalated"],
    `${path}.counts`,
  );

  const receipts = requireArray(report.receipts, `${path}.receipts`);
  receipts.forEach((receiptValue, index) => {
    const receiptPath = `${path}.receipts[${index}]`;
    const required = [
      "receiptId",
      "decision",
      "scope",
      "financialAuthority",
      "createdAt",
      "ruleVersion",
      "source",
      "sourceReference",
      "sourceSha256",
      "proofStatus",
      "proof",
      "reasonCodes",
      "dependentOutputIds",
      "retractedOutputIds",
    ];
    const receipt = requireFields(receiptValue, required, receiptPath);
    requireExactKeys(receipt, [...required, "supersedesSourceIdentity"], receiptPath);

    const reference = requireFields(
      receipt.sourceReference,
      ["fixtureId", "connectionId", "seq", "eventId", "identity"],
      `${receiptPath}.sourceReference`,
    );
    requireExactKeys(
      reference,
      ["fixtureId", "connectionId", "seq", "eventId", "identity"],
      `${receiptPath}.sourceReference`,
    );

    const proof = requireFields(receipt.proof, ["status"], `${receiptPath}.proof`);
    requireExactKeys(
      proof,
      ["status", "method", "network", "slot", "reason"],
      `${receiptPath}.proof`,
    );
    requireArray(receipt.reasonCodes, `${receiptPath}.reasonCodes`);
    requireArray(receipt.dependentOutputIds, `${receiptPath}.dependentOutputIds`);
    requireArray(receipt.retractedOutputIds, `${receiptPath}.retractedOutputIds`);
  });

  const outputs = requireArray(report.outputs, `${path}.outputs`);
  outputs.forEach((outputValue, index) => {
    const outputPath = `${path}.outputs[${index}]`;
    const required = [
      "outputId",
      "kind",
      "origin",
      "status",
      "summary",
      "createdAt",
      "dependencies",
      "parentOutputIds",
    ];
    const output = requireFields(outputValue, required, outputPath);
    requireExactKeys(output, [...required, "retractedByReceiptId"], outputPath);
    requireArray(output.dependencies, `${outputPath}.dependencies`);
    requireArray(output.parentOutputIds, `${outputPath}.parentOutputIds`);
  });
}

function validateResolutionStructure(resolutionValue, path) {
  const resolution = requireFields(
    resolutionValue,
    ["formatVersion", "market", "resolution", "evidence", "source", "authority"],
    path,
  );
  requireExactKeys(
    resolution,
    ["formatVersion", "market", "resolution", "evidence", "source", "authority"],
    path,
  );
  requireLiteral(resolution.formatVersion, "prediction-resolution/v1", `${path}.formatVersion`);

  const market = requireFields(
    resolution.market,
    [
      "marketId",
      "question",
      "displayQuestion",
      "fixtureId",
      "participantId",
      "observedMinute",
    ],
    `${path}.market`,
  );
  requireExactKeys(
    market,
    [
      "marketId",
      "question",
      "displayQuestion",
      "fixtureId",
      "participantId",
      "observedMinute",
    ],
    `${path}.market`,
  );
  requireNonEmptyString(market.question, `${path}.market.question`);
  requireNonEmptyString(market.displayQuestion, `${path}.market.displayQuestion`);
  requireNullableNonNegativeInteger(market.fixtureId, `${path}.market.fixtureId`);
  requireNullableNonNegativeInteger(market.participantId, `${path}.market.participantId`);
  requireNullableNonNegativeInteger(market.observedMinute, `${path}.market.observedMinute`);

  const outcome = requireFields(
    resolution.resolution,
    ["status", "provisionalOutcome", "finalOutcome", "rationale"],
    `${path}.resolution`,
  );
  requireExactKeys(
    outcome,
    ["status", "provisionalOutcome", "finalOutcome", "rationale"],
    `${path}.resolution`,
  );
  requireEnum(
    outcome.status,
    new Set([
      "WAITING_FOR_EVIDENCE",
      "PROVISIONAL_YES",
      "WITHDRAWN_AFTER_CORRECTION",
    ]),
    `${path}.resolution.status`,
  );
  if (outcome.provisionalOutcome !== null && outcome.provisionalOutcome !== "YES") {
    fail("REQUIRED_FIELD_MISSING", `${path}.resolution.provisionalOutcome is invalid`);
  }
  requireLiteral(outcome.finalOutcome, null, `${path}.resolution.finalOutcome`);
  requireNonEmptyString(outcome.rationale, `${path}.resolution.rationale`);

  const evidence = requireFields(
    resolution.evidence,
    [
      "initialSourceIdentity",
      "correctionSourceIdentity",
      "reportFingerprint",
      "proofStatus",
      "proofNetwork",
      "retractedOutputIds",
    ],
    `${path}.evidence`,
  );
  requireExactKeys(
    evidence,
    [
      "initialSourceIdentity",
      "correctionSourceIdentity",
      "reportFingerprint",
      "proofStatus",
      "proofNetwork",
      "retractedOutputIds",
    ],
    `${path}.evidence`,
  );
  requireEnum(evidence.proofStatus, PROOF_STATUSES, `${path}.evidence.proofStatus`);
  if (evidence.proofNetwork !== null) {
    requireEnum(evidence.proofNetwork, PROOF_NETWORKS, `${path}.evidence.proofNetwork`);
  }
  requireArray(evidence.retractedOutputIds, `${path}.evidence.retractedOutputIds`);

  const source = requireFields(
    resolution.source,
    ["mode", "provider", "endpoints"],
    `${path}.source`,
  );
  requireExactKeys(source, ["mode", "provider", "endpoints"], `${path}.source`);
  requireEnum(
    source.mode,
    new Set(["empty", "synthetic-fixture", "txline-live", "txline-historical"]),
    `${path}.source.mode`,
  );
  requireLiteral(source.provider, "txline", `${path}.source.provider`);
  const endpoints = requireFields(
    source.endpoints,
    ["stream", "historical", "proofValidation"],
    `${path}.source.endpoints`,
  );
  requireExactKeys(
    endpoints,
    ["stream", "historical", "proofValidation"],
    `${path}.source.endpoints`,
  );
  requireLiteral(endpoints.stream, "/api/scores/stream", `${path}.source.endpoints.stream`);
  requireLiteral(
    endpoints.historical,
    "/api/scores/historical/{fixtureId}",
    `${path}.source.endpoints.historical`,
  );
  requireLiteral(
    endpoints.proofValidation,
    "/api/scores/stat-validation",
    `${path}.source.endpoints.proofValidation`,
  );
}

function validateLineageStructure(lineageValue, path) {
  const fields = [
    "initialSourceIdentity",
    "correctionSourceIdentity",
    "correctionReceiptId",
    "correctionReasonCodes",
    "sourceEdges",
    "parentEdges",
    "externalOutputIds",
    "retractedExternalOutputIds",
  ];
  const lineage = requireFields(lineageValue, fields, path);
  requireExactKeys(lineage, fields, path);

  const reasonCodes = requireArray(lineage.correctionReasonCodes, `${path}.correctionReasonCodes`);
  reasonCodes.forEach((reason, index) =>
    requireNonEmptyString(reason, `${path}.correctionReasonCodes[${index}]`),
  );
  const sourceEdges = requireArray(lineage.sourceEdges, `${path}.sourceEdges`);
  sourceEdges.forEach((edgeValue, index) => {
    const edgePath = `${path}.sourceEdges[${index}]`;
    const edge = requireFields(edgeValue, ["sourceIdentity", "outputId"], edgePath);
    requireExactKeys(edge, ["sourceIdentity", "outputId"], edgePath);
  });
  const parentEdges = requireArray(lineage.parentEdges, `${path}.parentEdges`);
  parentEdges.forEach((edgeValue, index) => {
    const edgePath = `${path}.parentEdges[${index}]`;
    const edge = requireFields(edgeValue, ["parentOutputId", "outputId"], edgePath);
    requireExactKeys(edge, ["parentOutputId", "outputId"], edgePath);
  });
  requireArray(lineage.externalOutputIds, `${path}.externalOutputIds`);
  requireArray(lineage.retractedExternalOutputIds, `${path}.retractedExternalOutputIds`);
}

function validateRequiredStructure(sequence) {
  const topLevelFields = [
    "formatVersion",
    "intervalMs",
    "synthetic",
    "frameOrder",
    "fixture",
    "report",
    "authority",
    "frames",
    "integrity",
  ];
  requireFields(sequence, topLevelFields, "sequence");
  requireExactKeys(sequence, topLevelFields, "sequence");
  requireLiteral(sequence.intervalMs, 4500, "sequence.intervalMs");
  requireLiteral(sequence.synthetic, true, "sequence.synthetic");

  const fixture = requireFields(sequence.fixture, ["href", "sha256"], "sequence.fixture");
  requireExactKeys(fixture, ["href", "sha256"], "sequence.fixture");
  requireLiteral(fixture.href, "./fixtures/correction-goal.ndjson", "sequence.fixture.href");
  if (!HEX_SHA256.test(fixture.sha256)) {
    fail("REQUIRED_FIELD_MISSING", "sequence.fixture.sha256 must be a SHA-256 digest");
  }

  const reportLinks = requireFields(
    sequence.report,
    ["href", "receiptHref"],
    "sequence.report",
  );
  requireExactKeys(reportLinks, ["href", "receiptHref"], "sequence.report");
  requireLiteral(
    reportLinks.href,
    "./artifacts/correction-report.json",
    "sequence.report.href",
  );
  requireLiteral(
    reportLinks.receiptHref,
    "./artifacts/correction-receipt.json",
    "sequence.report.receiptHref",
  );

  const authorityFields = [
    "scope",
    "financialAuthority",
    "canTrade",
    "canSign",
    "canSettle",
    "canVerifySettlement",
  ];
  const authority = requireFields(sequence.authority, authorityFields, "sequence.authority");
  requireExactKeys(authority, authorityFields, "sequence.authority");

  sequence.frames.forEach((frame, index) => {
    const framePath = `sequence.frames[${index}]`;
    const frameFields = ["sceneId", "story", "health", "report", "resolution", "lineage"];
    requireFields(frame, frameFields, framePath);
    requireExactKeys(frame, frameFields, framePath);

    const storyFields = ["step", "label", "title", "caption", "announcement"];
    const story = requireFields(frame.story, storyFields, `${framePath}.story`);
    requireExactKeys(story, storyFields, `${framePath}.story`);
    if (!Number.isInteger(story.step) || story.step < 1 || story.step > 4) {
      fail("REQUIRED_FIELD_MISSING", `${framePath}.story.step must be from 1 through 4`);
    }
    for (const field of ["label", "title", "caption", "announcement"]) {
      requireNonEmptyString(story[field], `${framePath}.story.${field}`);
    }

    const healthFields = [
      "status",
      "mode",
      "scope",
      "financialAuthority",
      "inputCount",
      "reportFingerprint",
      "replayError",
    ];
    const health = requireFields(frame.health, healthFields, `${framePath}.health`);
    requireExactKeys(health, healthFields, `${framePath}.health`);
    requireLiteral(health.status, "ok", `${framePath}.health.status`);
    requireLiteral(health.mode, "static-replay", `${framePath}.health.mode`);
    requireNonNegativeInteger(health.inputCount, `${framePath}.health.inputCount`);
    requireLiteral(health.replayError, null, `${framePath}.health.replayError`);

    validateReportStructure(frame.report, `${framePath}.report`);
    validateResolutionStructure(frame.resolution, `${framePath}.resolution`);
    validateLineageStructure(frame.lineage, `${framePath}.lineage`);

    const resolutionAuthority = requireFields(
      frame.resolution.authority,
      authorityFields,
      `${framePath}.resolution.authority`,
    );
    requireExactKeys(
      resolutionAuthority,
      authorityFields,
      `${framePath}.resolution.authority`,
    );
  });

  const integrityFields = ["algorithm", "canonicalization", "checksum", "authenticates"];
  const integrity = requireFields(sequence.integrity, integrityFields, "sequence.integrity");
  requireExactKeys(integrity, integrityFields, "sequence.integrity");
}

function assertIdentifier(value, path, nullable = false) {
  if (nullable && value === null) return;
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > 256
  ) {
    fail("IDENTIFIER_INVALID", `${path} must be a non-empty identifier`);
  }
}

function validateIdentifiers(sequence) {
  sequence.frames.forEach((frame, frameIndex) => {
    const framePath = `sequence.frames[${frameIndex}]`;
    const report = frame.report;
    report.receipts.forEach((receipt, receiptIndex) => {
      const receiptPath = `${framePath}.report.receipts[${receiptIndex}]`;
      assertIdentifier(receipt.receiptId, `${receiptPath}.receiptId`);
      assertIdentifier(receipt.sourceReference.identity, `${receiptPath}.sourceReference.identity`);
      receipt.dependentOutputIds.forEach((id, index) =>
        assertIdentifier(id, `${receiptPath}.dependentOutputIds[${index}]`),
      );
      receipt.retractedOutputIds.forEach((id, index) =>
        assertIdentifier(id, `${receiptPath}.retractedOutputIds[${index}]`),
      );
      if (own(receipt, "supersedesSourceIdentity")) {
        assertIdentifier(
          receipt.supersedesSourceIdentity,
          `${receiptPath}.supersedesSourceIdentity`,
        );
      }
    });
    report.outputs.forEach((output, outputIndex) => {
      const outputPath = `${framePath}.report.outputs[${outputIndex}]`;
      assertIdentifier(output.outputId, `${outputPath}.outputId`);
      output.dependencies.forEach((id, index) =>
        assertIdentifier(id, `${outputPath}.dependencies[${index}]`),
      );
      output.parentOutputIds.forEach((id, index) =>
        assertIdentifier(id, `${outputPath}.parentOutputIds[${index}]`),
      );
      if (own(output, "retractedByReceiptId")) {
        assertIdentifier(output.retractedByReceiptId, `${outputPath}.retractedByReceiptId`);
      }
    });

    assertIdentifier(frame.resolution.market.marketId, `${framePath}.resolution.market.marketId`);
    assertIdentifier(
      frame.resolution.evidence.initialSourceIdentity,
      `${framePath}.resolution.evidence.initialSourceIdentity`,
      true,
    );
    assertIdentifier(
      frame.resolution.evidence.correctionSourceIdentity,
      `${framePath}.resolution.evidence.correctionSourceIdentity`,
      true,
    );
    frame.resolution.evidence.retractedOutputIds.forEach((id, index) =>
      assertIdentifier(
        id,
        `${framePath}.resolution.evidence.retractedOutputIds[${index}]`,
      ),
    );

    const lineage = frame.lineage;
    assertIdentifier(lineage.initialSourceIdentity, `${framePath}.lineage.initialSourceIdentity`);
    assertIdentifier(
      lineage.correctionSourceIdentity,
      `${framePath}.lineage.correctionSourceIdentity`,
      true,
    );
    assertIdentifier(
      lineage.correctionReceiptId,
      `${framePath}.lineage.correctionReceiptId`,
      true,
    );
    lineage.sourceEdges.forEach((edge, index) => {
      assertIdentifier(edge.sourceIdentity, `${framePath}.lineage.sourceEdges[${index}].sourceIdentity`);
      assertIdentifier(edge.outputId, `${framePath}.lineage.sourceEdges[${index}].outputId`);
    });
    lineage.parentEdges.forEach((edge, index) => {
      assertIdentifier(
        edge.parentOutputId,
        `${framePath}.lineage.parentEdges[${index}].parentOutputId`,
      );
      assertIdentifier(edge.outputId, `${framePath}.lineage.parentEdges[${index}].outputId`);
    });
    lineage.externalOutputIds.forEach((id, index) =>
      assertIdentifier(id, `${framePath}.lineage.externalOutputIds[${index}]`),
    );
    lineage.retractedExternalOutputIds.forEach((id, index) =>
      assertIdentifier(id, `${framePath}.lineage.retractedExternalOutputIds[${index}]`),
    );
  });
}

function validateFullAuthority(authority, path) {
  if (
    authority.scope !== "data_use_only" ||
    authority.financialAuthority !== false ||
    authority.canTrade !== false ||
    authority.canSign !== false ||
    authority.canSettle !== false ||
    authority.canVerifySettlement !== false
  ) {
    fail("AUTHORITY_BOUNDARY_INVALID", `${path} exceeds the data-use-only boundary`);
  }
}

function validateAuthorityBoundaries(sequence) {
  validateFullAuthority(sequence.authority, "sequence.authority");
  sequence.frames.forEach((frame, frameIndex) => {
    const framePath = `sequence.frames[${frameIndex}]`;
    if (
      frame.health.scope !== "data_use_only" ||
      frame.health.financialAuthority !== false
    ) {
      fail("AUTHORITY_BOUNDARY_INVALID", `${framePath}.health exceeds the authority boundary`);
    }
    if (
      frame.report.scope !== "data_use_only" ||
      frame.report.financialAuthority !== false
    ) {
      fail("AUTHORITY_BOUNDARY_INVALID", `${framePath}.report exceeds the authority boundary`);
    }
    frame.report.receipts.forEach((receipt, receiptIndex) => {
      if (receipt.scope !== "data_use_only" || receipt.financialAuthority !== false) {
        fail(
          "AUTHORITY_BOUNDARY_INVALID",
          `${framePath}.report.receipts[${receiptIndex}] exceeds the authority boundary`,
        );
      }
    });
    validateFullAuthority(frame.resolution.authority, `${framePath}.resolution.authority`);
  });
  if (sequence.integrity.authenticates !== false) {
    fail(
      "AUTHORITY_BOUNDARY_INVALID",
      "sequence.integrity must remain explicitly non-authenticating",
    );
  }
}

function nested(condition, message) {
  if (!condition) fail("NESTED_REPORT_INVALID", message);
}

function isTimestamp(value) {
  return typeof value === "string" && value.length > 0 && !Number.isNaN(Date.parse(value));
}

function validateProof(proof, path) {
  nested(PROOF_STATUSES.has(proof.status), `${path}.status is invalid`);
  if (own(proof, "method")) nested(typeof proof.method === "string", `${path}.method is invalid`);
  if (own(proof, "network")) {
    nested(PROOF_NETWORKS.has(proof.network), `${path}.network is invalid`);
  }
  if (own(proof, "slot")) {
    nested(Number.isInteger(proof.slot) && proof.slot >= 0, `${path}.slot is invalid`);
  }
  if (own(proof, "reason")) nested(typeof proof.reason === "string", `${path}.reason is invalid`);
}

async function validateNestedReports(sequence) {
  for (const [frameIndex, frame] of sequence.frames.entries()) {
    const path = `sequence.frames[${frameIndex}].report`;
    const report = frame.report;
    nested(report.formatVersion === "matchflight-report/v1", `${path}.formatVersion is invalid`);
    nested(typeof report.ruleVersion === "string" && report.ruleVersion.length > 0, `${path}.ruleVersion is invalid`);
    nested(isTimestamp(report.generatedAt), `${path}.generatedAt is invalid`);
    nested(Number.isInteger(report.inputCount) && report.inputCount >= 0, `${path}.inputCount is invalid`);
    nested(HEX_SHA256.test(report.inputDigest), `${path}.inputDigest is invalid`);
    for (const field of ["accepted", "quarantined", "retracted", "escalated"]) {
      nested(
        Number.isInteger(report.counts[field]) && report.counts[field] >= 0,
        `${path}.counts.${field} is invalid`,
      );
    }

    report.receipts.forEach((receipt, receiptIndex) => {
      const receiptPath = `${path}.receipts[${receiptIndex}]`;
      nested(DECISIONS.has(receipt.decision), `${receiptPath}.decision is invalid`);
      nested(isTimestamp(receipt.createdAt), `${receiptPath}.createdAt is invalid`);
      nested(
        typeof receipt.ruleVersion === "string" && receipt.ruleVersion.length > 0,
        `${receiptPath}.ruleVersion is invalid`,
      );
      nested(
        new Set(["txline-live", "txline-historical", "synthetic"]).has(receipt.source),
        `${receiptPath}.source is invalid`,
      );
      for (const field of ["fixtureId", "connectionId", "seq", "eventId"]) {
        nested(
          Number.isInteger(receipt.sourceReference[field]) &&
            receipt.sourceReference[field] >= 0,
          `${receiptPath}.sourceReference.${field} is invalid`,
        );
      }
      nested(HEX_SHA256.test(receipt.sourceSha256), `${receiptPath}.sourceSha256 is invalid`);
      nested(PROOF_STATUSES.has(receipt.proofStatus), `${receiptPath}.proofStatus is invalid`);
      validateProof(receipt.proof, `${receiptPath}.proof`);
      receipt.reasonCodes.forEach((reasonCode, index) =>
        nested(REASON_CODES.has(reasonCode), `${receiptPath}.reasonCodes[${index}] is invalid`),
      );
    });

    report.outputs.forEach((output, outputIndex) => {
      const outputPath = `${path}.outputs[${outputIndex}]`;
      nested(typeof output.kind === "string" && output.kind.length > 0, `${outputPath}.kind is invalid`);
      nested(
        output.origin === "matchflight" || output.origin === "external-agent",
        `${outputPath}.origin is invalid`,
      );
      nested(
        output.status === "active" || output.status === "retracted",
        `${outputPath}.status is invalid`,
      );
      nested(typeof output.summary === "string", `${outputPath}.summary is invalid`);
      nested(isTimestamp(output.createdAt), `${outputPath}.createdAt is invalid`);
    });

    nested(HEX_SHA256.test(report.reportFingerprint), `${path}.reportFingerprint is invalid`);
    nested(
      HEX_SHA256.test(frame.health.reportFingerprint),
      `sequence.frames[${frameIndex}].health.reportFingerprint is invalid`,
    );
    nested(
      HEX_SHA256.test(frame.resolution.evidence.reportFingerprint),
      `sequence.frames[${frameIndex}].resolution.evidence.reportFingerprint is invalid`,
    );
    nested(
      report.reportFingerprint === frame.health.reportFingerprint &&
        report.reportFingerprint === frame.resolution.evidence.reportFingerprint,
      `sequence.frames[${frameIndex}] report fingerprints disagree`,
    );

    const { reportFingerprint, ...reportBody } = report;
    const expectedFingerprint = await sha256Text(canonicalJson(reportBody));
    nested(
      reportFingerprint === expectedFingerprint,
      `${path}.reportFingerprint does not match its canonical report body`,
    );
  }
}

async function validateOuterChecksum(sequence) {
  const integrity = sequence.integrity;
  if (
    integrity.algorithm !== "sha256" ||
    integrity.canonicalization !== "matchflight-canonical-json/v1" ||
    !HEX_SHA256.test(integrity.checksum)
  ) {
    fail("CHECKSUM_MISMATCH", "The demo integrity envelope is invalid");
  }
  const { integrity: _integrity, ...body } = sequence;
  const expectedChecksum = await sha256Text(canonicalJson(body));
  if (expectedChecksum !== integrity.checksum) {
    fail("CHECKSUM_MISMATCH", "The demo checksum does not match its canonical body");
  }
}

export async function validateDemoSequence(input) {
  const sequence = validateVersionAndFrameOrder(input);
  validateRequiredStructure(sequence);
  validateIdentifiers(sequence);
  validateAuthorityBoundaries(sequence);
  await validateNestedReports(sequence);
  await validateOuterChecksum(sequence);
  return sequence;
}
