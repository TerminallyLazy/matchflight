#!/usr/bin/env node

import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SAMPLE_WORKFLOW,
  createRequestFromDraft,
} from "../web/evidenceops/workflow-editor.js";

const RESPONSE_LIMIT_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const TRUSTED_MODEL = "gemini-2.5-flash";
const TRUSTED_RESOLVED_MODEL_PATTERN = /^gemini-2\.5-flash(?:-\d{3})?$/;
const TRUSTED_REGION = "us-central1";
const TRUSTED_REVISION_PATTERN = /^matchflight-evidenceops-\d{5}-[a-z0-9]{3}$/;
const EXPECTED_EVENT_TYPES = [
  "request.accepted",
  "mapper.completed",
  "graph.validated",
  "revision.applied",
  "run.completed",
];
const EXPECTED_OUTPUT_IDS = SAMPLE_WORKFLOW.outputs.map(({ outputId }) => outputId);
const EVENT_BASE_KEYS = [
  "formatVersion",
  "operationId",
  "sequence",
  "occurredAt",
  "type",
];
const EVENT_KEYS = {
  "request.accepted": [...EVENT_BASE_KEYS, "candidateOutputCount"],
  "mapper.completed": [...EVENT_BASE_KEYS, "mapper"],
  "graph.validated": [...EVENT_BASE_KEYS, "outputCount", "edgeCount"],
  "revision.applied": [...EVENT_BASE_KEYS, "retractedOutputCount"],
  "run.completed": [...EVENT_BASE_KEYS, "result"],
  "run.failed": [
    ...EVENT_BASE_KEYS,
    "failedStage",
    "reasonCode",
    "retryable",
    "mapper",
  ],
};

function fail(message) {
  throw new Error(`EvidenceOps deployment verification failed: ${message}`);
}

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(`${label} is malformed`);
  }
  return value;
}

function nonEmptyString(value, label) {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(`${label} is missing`);
  }
  return value;
}

function safeProofValue(value, label, pattern, maximum = 128) {
  const string = nonEmptyString(value, label);
  if (string.length > maximum || !pattern.test(string)) fail(`${label} is unsafe or malformed`);
  return string;
}

function nonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) fail(`${label} is malformed`);
  return value;
}

function exactKeys(value, keys, label) {
  const actual = Object.keys(object(value, label)).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, index) => key !== expected[index])) {
    fail(`${label} contains unsafe or unexpected fields`);
  }
}

function requireLiteral(value, expected, label) {
  if (value !== expected) fail(`${label} is not ${JSON.stringify(expected)}`);
}

function requireFalse(value, label) {
  if (value !== false) fail(`${label} must be false`);
}

function requireStringArray(value, label) {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string" || !item)) {
    fail(`${label} is malformed`);
  }
  return value;
}

function sameOrderedValues(actual, expected) {
  return actual.length === expected.length && actual.every((value, index) => value === expected[index]);
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function proofIdentifier(value) {
  return `sha256:${sha256(value)}`;
}

function rejectTokenValues(value, token) {
  if (typeof token !== "string" || token.length === 0) return;
  if (typeof value === "string") {
    if (value === token) fail("response identifier or metadata equals the bearer token");
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) rejectTokenValues(item, token);
    return;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) rejectTokenValues(item, token);
  }
}

function validateBaseUrl(baseUrl, allowHttpForTest) {
  if (typeof baseUrl !== "string" || baseUrl.trim().length === 0) {
    fail("MATCHFLIGHT_EVIDENCEOPS_BASE_URL is required");
  }
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    fail("base URL is invalid");
  }
  if (parsed.protocol !== "https:" && !(allowHttpForTest && parsed.protocol === "http:")) {
    fail("base URL must use HTTPS");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    fail("base URL must not contain credentials, query parameters, or a fragment");
  }
  parsed.pathname = parsed.pathname.replace(/\/+$/, "");
  return parsed;
}

function requestUrl(base, pathname) {
  const prefix = base.pathname === "/" ? "" : base.pathname;
  const url = new URL(base);
  url.pathname = `${prefix}${pathname}`;
  return url;
}

function requestHeaders(token, additions = {}) {
  const headers = { ...additions };
  if (typeof token === "string" && token.length > 0) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function safeFetch(fetchImpl, input, init, stage) {
  const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  let response;
  try {
    response = await fetchImpl(input, {
      ...init,
      redirect: "error",
      signal: timeoutSignal,
    });
  } catch {
    fail(`${stage} request failed or redirected`);
  }
  const expectedUrl = new URL(input).href;
  if (response.redirected || response.url !== expectedUrl) {
    cancelBody(response);
    fail(`${stage} response URL does not match the requested URL`);
  }
  return response;
}

function cancelBody(response) {
  try {
    const cancellation = response.body?.cancel();
    cancellation?.catch?.(() => {});
  } catch {
    // A cancellation failure must not replace the bounded verifier error.
  }
}

async function responseText(response, stage) {
  const declaredLength = response.headers?.get?.("content-length");
  if (declaredLength !== null && declaredLength !== undefined) {
    if (!/^\d+$/.test(declaredLength)) {
      cancelBody(response);
      fail(`${stage} content-length is malformed`);
    }
    if (Number(declaredLength) > RESPONSE_LIMIT_BYTES) {
      cancelBody(response);
      fail(`${stage} content-length exceeds the verification size limit`);
    }
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    fail(`${stage} response body is unavailable`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let byteCount = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      byteCount += value.byteLength;
      if (byteCount > RESPONSE_LIMIT_BYTES) {
        try {
          const cancellation = reader.cancel();
          cancellation?.catch?.(() => {});
        } catch {
          // The size violation remains the only reported error.
        }
        fail(`${stage} streamed response exceeds the verification size limit`);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    return body;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("EvidenceOps deployment verification failed:")
    ) throw error;
    try {
      const cancellation = reader.cancel();
      cancellation?.catch?.(() => {});
    } catch {
      // The bounded read failure remains the only reported error.
    }
    fail(`${stage} response body could not be read`);
  }
}

function requireResponse(response, stage, expectedContentType) {
  if (!response || typeof response.status !== "number" || response.status < 200 || response.status >= 300) {
    fail(`${stage} response status was not successful`);
  }
  const contentType = response.headers?.get?.("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes(expectedContentType)) {
    fail(`${stage} response content-type must include ${expectedContentType}`);
  }
}

function parseJson(body, stage) {
  try {
    return JSON.parse(body);
  } catch {
    fail(`${stage} response is not valid JSON`);
  }
}

function validateHealth(value) {
  const report = object(value, "health response");
  const evidenceOps = object(report.evidenceOps, "health evidenceOps");
  requireLiteral(evidenceOps.configured, true, "health configured state");
  requireLiteral(evidenceOps.provider, "google-vertex-ai", "health provider");
  requireLiteral(evidenceOps.mode, "vertex-ai", "health mode");
  const model = safeProofValue(
    evidenceOps.model,
    "health model",
    /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/,
  );
  const deployment = object(evidenceOps.deployment, "health deployment");
  const region = safeProofValue(
    deployment.region,
    "health deployment region",
    /^[a-z0-9][a-z0-9-]*$/,
    63,
  );
  const revision = safeProofValue(
    deployment.revision,
    "health deployment revision",
    /^[a-z0-9][a-z0-9-]*$/,
  );
  requireLiteral(model, TRUSTED_MODEL, "health model");
  requireLiteral(region, TRUSTED_REGION, "health deployment region");
  if (!TRUSTED_REVISION_PATTERN.test(revision)) {
    fail("health deployment revision does not match the trusted Cloud Run format");
  }
  return { model, region, revision };
}

function validateMapper(value, label) {
  const mapper = object(value, label);
  const allowedKeys = ["provider", "mode", "model", "resolvedModelVersion", "usage"];
  if (Object.keys(mapper).some((key) => !allowedKeys.includes(key))) {
    fail(`${label} contains unsafe or unexpected fields`);
  }
  requireLiteral(mapper.provider, "google-vertex-ai", `${label} provider`);
  requireLiteral(mapper.mode, "vertex-ai", `${label} mode`);
  safeProofValue(mapper.model, `${label} model`, /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
  requireLiteral(mapper.model, TRUSTED_MODEL, `${label} model`);
  const resolvedModelVersion = safeProofValue(
    mapper.resolvedModelVersion,
    `${label} resolved model version`,
    /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/,
    80,
  );
  if (!TRUSTED_RESOLVED_MODEL_PATTERN.test(resolvedModelVersion)) {
    fail(`${label} resolved model version does not match the trusted Gemini version format`);
  }
  if (mapper.usage !== undefined) {
    const usage = object(mapper.usage, `${label} usage`);
    if (Object.keys(usage).some((key) => ![
      "promptTokenCount",
      "candidatesTokenCount",
      "totalTokenCount",
    ].includes(key))) fail(`${label} usage contains unsafe or unexpected fields`);
    for (const [key, count] of Object.entries(usage)) {
      nonNegativeInteger(count, `${label} usage ${key}`);
    }
  }
  return mapper;
}

function mapperUsageMatches(left, right) {
  if (left === undefined || right === undefined) return left === right;
  return ["promptTokenCount", "candidatesTokenCount", "totalTokenCount"]
    .every((key) => left[key] === right[key]);
}

function validateIdentifier(value, label) {
  const identifier = nonEmptyString(value, label);
  if (identifier.length > 128 || !/^[a-zA-Z0-9._:-]+$/.test(identifier)) {
    fail(`${label} is malformed`);
  }
  return identifier;
}

function validateResult(value) {
  const completed = object(value, "completed result");
  exactKeys(completed, [
    "formatVersion",
    "runId",
    "executedAt",
    "workflowName",
    "sourceKey",
    "mapper",
    "mapSummary",
    "revisions",
    "outputs",
    "outcome",
    "receipt",
    "authority",
  ], "completed result");
  requireLiteral(completed.formatVersion, "evidenceops-result/v1", "result format version");
  const runId = validateIdentifier(completed.runId, "result run ID");
  if (Number.isNaN(Date.parse(completed.executedAt))) fail("result execution time is malformed");
  requireLiteral(completed.workflowName, SAMPLE_WORKFLOW.workflowName, "result workflow name");
  requireLiteral(completed.sourceKey, SAMPLE_WORKFLOW.sourceKey, "result source key");
  nonEmptyString(completed.mapSummary, "result map summary");
  const mapper = validateMapper(completed.mapper, "result mapper");

  const revisions = object(completed.revisions, "result revisions");
  exactKeys(revisions, ["original", "corrected"], "result revisions");
  for (const name of ["original", "corrected"]) {
    const revision = object(revisions[name], `result ${name} revision`);
    exactKeys(revision, ["revision", "sourceIdentity", "semanticDigest"], `result ${name} revision`);
    if (!Number.isInteger(revision.revision) || revision.revision < 1) fail(`result ${name} revision is malformed`);
    nonEmptyString(revision.sourceIdentity, `result ${name} source identity`);
    if (typeof revision.semanticDigest !== "string" || !/^[a-f0-9]{64}$/.test(revision.semanticDigest)) {
      fail(`result ${name} semantic digest is malformed`);
    }
  }
  const expectedOriginalDigest = sha256(SAMPLE_WORKFLOW.originalSource);
  const expectedCorrectedDigest = sha256(SAMPLE_WORKFLOW.correctedSource);
  requireLiteral(revisions.original.revision, 1, "result original revision number");
  requireLiteral(revisions.corrected.revision, 2, "result corrected revision number");
  requireLiteral(
    revisions.original.semanticDigest,
    expectedOriginalDigest,
    "result original revision digest",
  );
  requireLiteral(
    revisions.corrected.semanticDigest,
    expectedCorrectedDigest,
    "result corrected revision digest",
  );
  const expectedOriginalIdentity =
    `evidence:${SAMPLE_WORKFLOW.sourceKey}:revision:1:${expectedOriginalDigest}`;
  const expectedCorrectedIdentity =
    `evidence:${SAMPLE_WORKFLOW.sourceKey}:revision:2:${expectedCorrectedDigest}`;
  requireLiteral(
    revisions.original.sourceIdentity,
    expectedOriginalIdentity,
    "result original revision identity",
  );
  requireLiteral(
    revisions.corrected.sourceIdentity,
    expectedCorrectedIdentity,
    "result corrected revision identity",
  );
  if (
    revisions.original.semanticDigest === revisions.corrected.semanticDigest ||
    revisions.original.sourceIdentity === revisions.corrected.sourceIdentity
  ) fail("result revisions do not prove a genuine source change");

  if (!Array.isArray(completed.outputs) || completed.outputs.length !== EXPECTED_OUTPUT_IDS.length) {
    fail("result output count does not match the committed sample");
  }
  for (const output of completed.outputs) {
    exactKeys(output, [
      "outputId",
      "kind",
      "summary",
      "dependsOnSource",
      "parentOutputIds",
      "status",
    ], "result output");
    validateIdentifier(output.outputId, "result output ID");
    nonEmptyString(output.kind, "result output kind");
    nonEmptyString(output.summary, "result output summary");
    if (typeof output.dependsOnSource !== "boolean" || !Array.isArray(output.parentOutputIds)) {
      fail("result output topology is malformed");
    }
    for (const parent of output.parentOutputIds) validateIdentifier(parent, "result parent output ID");
    requireLiteral(output.status, "retracted", "result output status");
  }
  const outputIds = completed.outputs.map(({ outputId }) => outputId);
  if (!sameOrderedValues(outputIds, EXPECTED_OUTPUT_IDS)) {
    fail("result outputs do not match the committed sample");
  }
  const outputById = new Map(completed.outputs.map((output) => [output.outputId, output]));
  let topologyEdgeCount = 0;
  for (const output of completed.outputs) {
    const parents = output.parentOutputIds;
    if (new Set(parents).size !== parents.length) fail("result topology contains duplicate edges");
    for (const parentId of parents) {
      if (parentId === output.outputId || !outputById.has(parentId)) {
        fail("result topology contains an invalid parent edge");
      }
    }
    topologyEdgeCount += parents.length + (output.dependsOnSource ? 1 : 0);
  }
  const visiting = new Set();
  const visited = new Set();
  const visit = (outputId) => {
    if (visiting.has(outputId)) fail("result topology contains a cycle");
    if (visited.has(outputId)) return;
    visiting.add(outputId);
    for (const parentId of outputById.get(outputId).parentOutputIds) visit(parentId);
    visiting.delete(outputId);
    visited.add(outputId);
  };
  for (const outputId of EXPECTED_OUTPUT_IDS) visit(outputId);
  const reachable = new Set(
    completed.outputs.filter(({ dependsOnSource }) => dependsOnSource).map(({ outputId }) => outputId),
  );
  let changed = true;
  while (changed) {
    changed = false;
    for (const output of completed.outputs) {
      if (!reachable.has(output.outputId) && output.parentOutputIds.some((id) => reachable.has(id))) {
        reachable.add(output.outputId);
        changed = true;
      }
    }
  }
  if (EXPECTED_OUTPUT_IDS.some((outputId) => !reachable.has(outputId))) {
    fail("result retraction set contains outputs that are not reachable from the corrected source");
  }

  const outcome = object(completed.outcome, "result outcome");
  exactKeys(outcome, ["decision", "reason", "retractedOutputIds"], "result outcome");
  requireLiteral(outcome.decision, "RETRACT_DEPENDENTS", "result outcome decision");
  requireLiteral(outcome.reason, "SOURCE_SEMANTIC_SUPERSEDED", "result outcome reason");
  const outcomeIds = requireStringArray(outcome.retractedOutputIds, "result retracted output IDs");

  const receipt = object(completed.receipt, "result receipt");
  const receiptKeys = [
    "receiptId",
    "decision",
    "reasonCodes",
    "sourceIdentity",
    "retractedOutputIds",
    "scope",
    "financialAuthority",
    "supersedesSourceIdentity",
  ];
  exactKeys(receipt, receiptKeys, "result receipt");
  if (typeof receipt.receiptId !== "string" || !/^[a-f0-9]{64}$/.test(receipt.receiptId)) {
    fail("result receipt ID is malformed");
  }
  requireLiteral(receipt.decision, "RETRACT_DEPENDENTS", "result receipt decision");
  const reasonCodes = requireStringArray(receipt.reasonCodes, "result receipt reason codes");
  if (
    !sameOrderedValues(reasonCodes, ["SOURCE_SEMANTIC_SUPERSEDED"]) ||
    reasonCodes.some((code) => !/^[A-Z][A-Z0-9_]{0,79}$/.test(code))
  ) fail("result receipt reason codes do not match the committed correction");
  nonEmptyString(receipt.sourceIdentity, "result receipt source identity");
  nonEmptyString(receipt.supersedesSourceIdentity, "result superseded source identity");
  requireLiteral(
    receipt.sourceIdentity,
    expectedCorrectedIdentity,
    "result receipt corrected source identity",
  );
  requireLiteral(
    receipt.supersedesSourceIdentity,
    expectedOriginalIdentity,
    "result receipt superseded source identity",
  );
  const receiptIds = requireStringArray(receipt.retractedOutputIds, "result receipt retracted output IDs");
  requireLiteral(receipt.scope, "data_use_only", "result receipt scope");
  requireFalse(receipt.financialAuthority, "result receipt financial authority");

  if (!sameOrderedValues(outcomeIds, EXPECTED_OUTPUT_IDS) || !sameOrderedValues(receiptIds, EXPECTED_OUTPUT_IDS)) {
    fail("result retraction set does not match the committed sample");
  }

  const authority = object(completed.authority, "result authority");
  exactKeys(authority, [
    "scope",
    "financialAuthority",
    "canSign",
    "canSettle",
    "canMoveFunds",
    "inputRetention",
    "rawCustomerTextLogged",
  ], "result authority");
  requireLiteral(authority.scope, "data_use_only", "result authority scope");
  requireFalse(authority.financialAuthority, "result financial authority");
  requireFalse(authority.canSign, "result signing authority");
  requireFalse(authority.canSettle, "result settlement authority");
  requireFalse(authority.canMoveFunds, "result fund movement authority");
  requireLiteral(authority.inputRetention, "none", "result input retention");
  requireFalse(authority.rawCustomerTextLogged, "result raw customer text logging");

  return {
    runId,
    mapper,
    receiptId: receipt.receiptId,
    reasonCodes,
    authority,
    topologyEdgeCount,
  };
}

function validateEvents(events, healthDescriptor) {
  if (!Array.isArray(events) || events.length === 0) fail("NDJSON stream is empty");
  const actualTypes = events.map((event) => object(event, "event").type);
  if (!sameOrderedValues(actualTypes, EXPECTED_EVENT_TYPES)) {
    if (actualTypes.at(-1) === "run.failed") fail("terminal event reports a failed run");
    fail("event order does not contain one exact terminal completion");
  }

  let streamOperationId;
  for (const [index, event] of events.entries()) {
    const type = event.type;
    if (!Object.hasOwn(EVENT_KEYS, type)) fail("event type is malformed");
    exactKeys(event, EVENT_KEYS[type], `${type} event`);
    requireLiteral(event.formatVersion, "evidenceops-event/v1", `${type} event format version`);
    const eventOperationId = validateIdentifier(event.operationId, `${type} event operation ID`);
    streamOperationId ??= eventOperationId;
    requireLiteral(eventOperationId, streamOperationId, `${type} event operation ID`);
    requireLiteral(event.sequence, index + 1, `${type} event sequence`);
    if (typeof event.occurredAt !== "string" || Number.isNaN(Date.parse(event.occurredAt))) {
      fail(`${type} event time is malformed`);
    }
  }

  const accepted = events[0];
  requireLiteral(accepted.candidateOutputCount, EXPECTED_OUTPUT_IDS.length, "accepted candidate count");
  const mapped = validateMapper(events[1].mapper, "mapper completion");
  if (mapped.model !== healthDescriptor.model) fail("mapper model does not match health");
  const graph = events[2];
  requireLiteral(graph.outputCount, EXPECTED_OUTPUT_IDS.length, "validated output count");
  const edgeCount = nonNegativeInteger(graph.edgeCount, "validated edge count");
  const revision = events[3];
  requireLiteral(revision.retractedOutputCount, EXPECTED_OUTPUT_IDS.length, "revision retraction count");
  const completed = validateResult(events[4].result);
  requireLiteral(edgeCount, completed.topologyEdgeCount, "validated topology edge count");
  if (
    completed.mapper.provider !== mapped.provider ||
    completed.mapper.mode !== mapped.mode ||
    completed.mapper.model !== mapped.model ||
    completed.mapper.resolvedModelVersion !== mapped.resolvedModelVersion
  ) fail("terminal mapper provenance mismatch with mapper completion");
  if (!mapperUsageMatches(completed.mapper.usage, mapped.usage)) {
    fail("terminal mapper usage does not match the mapper completion provenance");
  }

  return {
    operationId: streamOperationId,
    edgeCount,
    completed,
  };
}

function parseNdjson(body) {
  const lines = body.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length === 0) fail("NDJSON response is empty");
  return lines.map((line) => {
    try {
      return JSON.parse(line);
    } catch {
      fail("NDJSON response contains malformed JSON");
    }
  });
}

function rejectSourceLeakage(serialized, label) {
  for (const source of [SAMPLE_WORKFLOW.originalSource, SAMPLE_WORKFLOW.correctedSource]) {
    if (serialized.includes(source)) fail(`${label} contains source text leakage`);
  }
}

export async function verifyEvidenceOpsDeployment({
  baseUrl,
  token,
  fetchImpl = fetch,
  allowHttpForTest = false,
}) {
  if (typeof fetchImpl !== "function") fail("fetch implementation is unavailable");
  const base = validateBaseUrl(baseUrl, allowHttpForTest);
  const authorizationHeaders = requestHeaders(token);

  const healthResponse = await safeFetch(
    fetchImpl,
    requestUrl(base, "/health"),
    { method: "GET", headers: authorizationHeaders },
    "health",
  );
  requireResponse(healthResponse, "health", "application/json");
  const healthBody = await responseText(healthResponse, "health");
  const parsedHealth = parseJson(healthBody, "health");
  rejectTokenValues(parsedHealth, token);
  const healthDescriptor = validateHealth(parsedHealth);

  const request = createRequestFromDraft(SAMPLE_WORKFLOW);
  const runResponse = await safeFetch(
    fetchImpl,
    requestUrl(base, "/api/evidenceops"),
    {
      method: "POST",
      headers: requestHeaders(token, {
        Accept: "application/x-ndjson",
        "Content-Type": "application/json",
      }),
      body: JSON.stringify(request),
    },
    "EvidenceOps run",
  );
  requireResponse(runResponse, "EvidenceOps run", "application/x-ndjson");
  const runBody = await responseText(runResponse, "EvidenceOps run");
  rejectSourceLeakage(runBody, "EvidenceOps stream");
  const events = parseNdjson(runBody);
  rejectTokenValues(events, token);
  const verified = validateEvents(events, healthDescriptor);

  const proof = {
    formatVersion: "evidenceops-deployment-proof/v1",
    health: {
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: healthDescriptor.model,
      region: healthDescriptor.region,
      deploymentRevision: healthDescriptor.revision,
    },
    run: {
      operationId: proofIdentifier(verified.operationId),
      runId: proofIdentifier(verified.completed.runId),
      receiptId: proofIdentifier(verified.completed.receiptId),
      mapperProvider: verified.completed.mapper.provider,
      mapperMode: verified.completed.mapper.mode,
      mapperModel: verified.completed.mapper.model,
      mapperResolvedModelVersion: verified.completed.mapper.resolvedModelVersion,
      candidateOutputCount: EXPECTED_OUTPUT_IDS.length,
      validatedOutputCount: EXPECTED_OUTPUT_IDS.length,
      dependencyEdgeCount: verified.edgeCount,
      retractedOutputCount: EXPECTED_OUTPUT_IDS.length,
      reasonCodes: [...verified.completed.reasonCodes],
      scope: verified.completed.authority.scope,
      financialAuthority: verified.completed.authority.financialAuthority,
      canSign: verified.completed.authority.canSign,
      canSettle: verified.completed.authority.canSettle,
      canMoveFunds: verified.completed.authority.canMoveFunds,
      inputRetention: verified.completed.authority.inputRetention,
      rawCustomerTextLogged: verified.completed.authority.rawCustomerTextLogged,
    },
  };
  rejectSourceLeakage(JSON.stringify(proof), "sanitized proof");
  return proof;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  verifyEvidenceOpsDeployment({
    baseUrl: process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL,
    token: process.env.MATCHFLIGHT_EVIDENCEOPS_TOKEN,
  }).then(
    (proof) => process.stdout.write(`${JSON.stringify(proof, null, 2)}\n`),
    () => {
      process.stderr.write("EvidenceOps deployment verification failed.\n");
      process.exitCode = 1;
    },
  );
}
