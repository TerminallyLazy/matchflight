const NDJSON_MEDIA_TYPE = "application/x-ndjson";
const JSON_BODY_LIMIT = 64 * 1024;
const NDJSON_LINE_LIMIT = 1024 * 1024;
const SAFE_IDENTIFIER_LIMIT = 200;

const SUCCESS_EVENT_ORDER = [
  "request.accepted",
  "mapper.completed",
  "graph.validated",
  "revision.applied",
  "run.completed",
];

const FAILURE_STAGES = new Set(["mapper", "graph_validation", "revision"]);
const FAILURE_REASON_CODES = new Set([
  "MAPPER_UNAVAILABLE",
  "UNSAFE_PROPOSAL_BLOCKED",
  "REVISION_REJECTED",
  "UNEXPECTED_FAILURE",
]);
const MAPPER_PROVIDERS = new Set(["google-vertex-ai", "local-fixture"]);
const MAPPER_MODES = new Set(["vertex-ai", "fixture"]);

const COMMON_EVENT_KEYS = [
  "formatVersion",
  "operationId",
  "sequence",
  "occurredAt",
  "type",
];
const EVENT_KEYS = {
  "request.accepted": [...COMMON_EVENT_KEYS, "candidateOutputCount"],
  "mapper.completed": [...COMMON_EVENT_KEYS, "mapper"],
  "graph.validated": [...COMMON_EVENT_KEYS, "outputCount", "edgeCount"],
  "revision.applied": [...COMMON_EVENT_KEYS, "retractedOutputCount"],
  "run.completed": [...COMMON_EVENT_KEYS, "result"],
  "run.failed": [
    ...COMMON_EVENT_KEYS,
    "failedStage",
    "reasonCode",
    "retryable",
    "mapper",
  ],
};

export class EvidenceOpsProtocolError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "EvidenceOpsProtocolError";

    for (const property of [
      "status",
      "error",
      "errorCode",
      "operationId",
      "failedStage",
      "reasonCode",
      "retryable",
      "mapper",
    ]) {
      if (Object.prototype.hasOwnProperty.call(details, property)) {
        this[property] = details[property];
      }
    }
  }
}

function protocolError(message, details) {
  return new EvidenceOpsProtocolError(message, details);
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function boundedAbortError() {
  const error = new Error("EvidenceOps operation was aborted.");
  error.name = "AbortError";
  return error;
}

function throwIfAborted(error, signal) {
  if (signal?.aborted || (isRecord(error) && error.name === "AbortError")) {
    throw boundedAbortError();
  }
}

function createBodyReader(body, invalidMessage) {
  try {
    return body.getReader();
  } catch (error) {
    throwIfAborted(error);
    throw protocolError(invalidMessage);
  }
}

function mediaType(response) {
  return (response.headers?.get("content-type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase();
}

function isJsonMediaType(value) {
  return value === "application/json" || value.endsWith("+json");
}

function isSafeString(value, maximumLength = SAFE_IDENTIFIER_LIMIT) {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maximumLength
  );
}

function isStringWithin(value, minimumLength, maximumLength = NDJSON_LINE_LIMIT) {
  return (
    typeof value === "string" &&
    value.length >= minimumLength &&
    value.length <= maximumLength
  );
}

function isIdentifier(value) {
  return isStringWithin(value, 1, 128) && /^[a-zA-Z0-9._:-]+$/.test(value);
}

function isDateTime(value) {
  if (!isStringWithin(value, 1)) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?Z$/.exec(
    value,
  );
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return day >= 1 && day <= daysInMonth[month - 1];
}

function hasOnlyKeys(value, allowedKeys) {
  const allowed = new Set(allowedKeys);
  return Object.keys(value).every((key) => allowed.has(key));
}

function hasExactKeys(value, requiredKeys, optionalKeys = []) {
  if (!isRecord(value)) return false;
  return (
    requiredKeys.every((key) => Object.prototype.hasOwnProperty.call(value, key)) &&
    hasOnlyKeys(value, [...requiredKeys, ...optionalKeys])
  );
}

function isBoundedCount(value, { positive = false } = {}) {
  return (
    Number.isInteger(value) &&
    (positive ? value > 0 : value >= 0) &&
    value <= 12
  );
}

function isNonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function safeErrorCode(value) {
  return typeof value === "string" && /^[A-Za-z0-9_.-]{1,80}$/.test(value)
    ? value
    : "request_failed";
}

async function readBoundedText(response, limit = JSON_BODY_LIMIT) {
  if (!response.body) return "";

  const reader = createBodyReader(
    response.body,
    "EvidenceOps returned an invalid response body.",
  );
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let byteCount = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        throw protocolError("EvidenceOps returned an invalid response body.");
      }
      byteCount += value.byteLength;
      if (byteCount > limit) {
        throw protocolError("EvidenceOps response exceeded the safe size limit.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // The bounded error below remains the public failure surface.
    }
    throwIfAborted(error);
    if (error instanceof EvidenceOpsProtocolError) throw error;
    throw protocolError("EvidenceOps returned an unreadable response body.");
  }
}

async function readBoundedJson(response, invalidMessage) {
  const text = await readBoundedText(response);
  try {
    return JSON.parse(text);
  } catch {
    throw protocolError(invalidMessage, { status: response.status });
  }
}

async function responseError(response) {
  let errorCode = "request_failed";
  if (isJsonMediaType(mediaType(response))) {
    try {
      const body = await readBoundedJson(
        response,
        "EvidenceOps returned an invalid error response.",
      );
      if (isRecord(body)) errorCode = safeErrorCode(body.error);
    } catch (error) {
      throwIfAborted(error);
      if (error instanceof EvidenceOpsProtocolError) {
        return protocolError(
          `EvidenceOps returned HTTP ${response.status} (${errorCode}).`,
          { status: response.status, error: errorCode, errorCode },
        );
      }
    }
  }
  return protocolError(
    `EvidenceOps returned HTTP ${response.status} (${errorCode}).`,
    { status: response.status, error: errorCode, errorCode },
  );
}

function validateDeployment(value) {
  if (!isRecord(value)) {
    throw protocolError("EvidenceOps runtime metadata was invalid.");
  }

  const deployment = {};
  if (value.revision !== undefined) {
    if (!isSafeString(value.revision)) {
      throw protocolError("EvidenceOps runtime metadata was invalid.");
    }
    deployment.revision = value.revision.trim();
  }
  if (value.region !== undefined) {
    if (!isSafeString(value.region)) {
      throw protocolError("EvidenceOps runtime metadata was invalid.");
    }
    deployment.region = value.region.trim();
  }
  return Object.freeze(deployment);
}

function validateRuntimeMetadata(body) {
  const runtime = isRecord(body) ? body.evidenceOps : null;
  if (
    !isRecord(runtime) ||
    typeof runtime.configured !== "boolean" ||
    typeof runtime.liveCallVerified !== "boolean" ||
    typeof runtime.fixtureAvailable !== "boolean"
  ) {
    throw protocolError("EvidenceOps runtime metadata was invalid.");
  }

  const safe = {
    configured: runtime.configured,
    liveCallVerified: runtime.liveCallVerified,
    fixtureAvailable: runtime.fixtureAvailable,
  };

  if (runtime.configured) {
    if (
      !MAPPER_PROVIDERS.has(runtime.provider) ||
      !MAPPER_MODES.has(runtime.mode) ||
      !isSafeString(runtime.model) ||
      (runtime.mode === "vertex-ai" && runtime.provider !== "google-vertex-ai") ||
      (runtime.mode === "fixture" && runtime.provider !== "local-fixture")
    ) {
      throw protocolError("EvidenceOps runtime metadata was invalid.");
    }
    safe.provider = runtime.provider;
    safe.mode = runtime.mode;
    safe.model = runtime.model.trim();
  }

  if (runtime.deployment !== undefined) {
    safe.deployment = validateDeployment(runtime.deployment);
  }

  return Object.freeze(safe);
}

export async function inspectEvidenceOpsRuntime({ signal } = {}) {
  let response;
  try {
    response = await fetch("/health", {
      method: "GET",
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    throwIfAborted(error, signal);
    throw protocolError("EvidenceOps runtime check failed.");
  }

  if (!response.ok) throw await responseError(response);
  if (!isJsonMediaType(mediaType(response))) {
    throw protocolError("EvidenceOps runtime metadata was unavailable.", {
      status: response.status,
    });
  }

  const body = await readBoundedJson(
    response,
    "EvidenceOps runtime metadata was invalid.",
  );
  return validateRuntimeMetadata(body);
}

function validateUsage(value) {
  const keys = ["promptTokenCount", "candidatesTokenCount", "totalTokenCount"];
  if (!hasExactKeys(value, [], keys)) return false;
  return Object.values(value).every(
    (count) => Number.isSafeInteger(count) && count >= 0,
  );
}

function validateMapper(value, allowCompletionMetadata) {
  const optionalKeys = allowCompletionMetadata
    ? ["resolvedModelVersion", "usage"]
    : [];
  if (
    !hasExactKeys(value, ["provider", "mode", "model"], optionalKeys) ||
    !MAPPER_PROVIDERS.has(value.provider) ||
    !MAPPER_MODES.has(value.mode) ||
    !isStringWithin(value.model, 1)
  ) {
    return false;
  }
  if (
    value.resolvedModelVersion !== undefined &&
    !isStringWithin(value.resolvedModelVersion, 1)
  ) {
    return false;
  }
  return value.usage === undefined || validateUsage(value.usage);
}

function validateRevision(value) {
  return (
    hasExactKeys(value, ["revision", "sourceIdentity", "semanticDigest"]) &&
    Number.isSafeInteger(value.revision) &&
    value.revision > 0 &&
    isStringWithin(value.sourceIdentity, 1) &&
    typeof value.semanticDigest === "string" &&
    /^[a-f0-9]{64}$/.test(value.semanticDigest)
  );
}

function validateOutput(value) {
  return (
    hasExactKeys(value, [
      "outputId",
      "kind",
      "summary",
      "dependsOnSource",
      "parentOutputIds",
      "status",
    ]) &&
    isIdentifier(value.outputId) &&
    isStringWithin(value.kind, 1, 80) &&
    isStringWithin(value.summary, 1, 500) &&
    typeof value.dependsOnSource === "boolean" &&
    Array.isArray(value.parentOutputIds) &&
    value.parentOutputIds.length <= 12 &&
    value.parentOutputIds.every(isIdentifier) &&
    ["unaffected", "active", "retracted"].includes(value.status)
  );
}

function validateOutcome(value) {
  return (
    hasExactKeys(value, ["decision", "reason", "retractedOutputIds"]) &&
    value.decision === "RETRACT_DEPENDENTS" &&
    value.reason === "SOURCE_SEMANTIC_SUPERSEDED" &&
    Array.isArray(value.retractedOutputIds) &&
    value.retractedOutputIds.length <= 12 &&
    value.retractedOutputIds.every(isIdentifier)
  );
}

function validateReceipt(value) {
  return (
    hasExactKeys(
      value,
      [
        "receiptId",
        "decision",
        "reasonCodes",
        "sourceIdentity",
        "retractedOutputIds",
        "scope",
        "financialAuthority",
      ],
      ["supersedesSourceIdentity"],
    ) &&
    typeof value.receiptId === "string" &&
    /^[a-f0-9]{64}$/.test(value.receiptId) &&
    value.decision === "RETRACT_DEPENDENTS" &&
    Array.isArray(value.reasonCodes) &&
    value.reasonCodes.every((code) => isStringWithin(code, 1)) &&
    isStringWithin(value.sourceIdentity, 1) &&
    (value.supersedesSourceIdentity === undefined ||
      isStringWithin(value.supersedesSourceIdentity, 1)) &&
    Array.isArray(value.retractedOutputIds) &&
    value.retractedOutputIds.length <= 12 &&
    value.retractedOutputIds.every(isIdentifier) &&
    value.scope === "data_use_only" &&
    value.financialAuthority === false
  );
}

function validateAuthority(value) {
  return (
    hasExactKeys(value, [
      "scope",
      "financialAuthority",
      "canSign",
      "canSettle",
      "canMoveFunds",
      "inputRetention",
      "rawCustomerTextLogged",
    ]) &&
    value.scope === "data_use_only" &&
    value.financialAuthority === false &&
    value.canSign === false &&
    value.canSettle === false &&
    value.canMoveFunds === false &&
    value.inputRetention === "none" &&
    value.rawCustomerTextLogged === false
  );
}

function validateResult(value) {
  return (
    hasExactKeys(value, [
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
    ]) &&
    value.formatVersion === "evidenceops-result/v1" &&
    isStringWithin(value.runId, 1) &&
    isDateTime(value.executedAt) &&
    isStringWithin(value.workflowName, 1, 120) &&
    isIdentifier(value.sourceKey) &&
    validateMapper(value.mapper, true) &&
    isStringWithin(value.mapSummary, 1, 500) &&
    hasExactKeys(value.revisions, ["original", "corrected"]) &&
    validateRevision(value.revisions.original) &&
    validateRevision(value.revisions.corrected) &&
    Array.isArray(value.outputs) &&
    value.outputs.length >= 1 &&
    value.outputs.length <= 12 &&
    value.outputs.every(validateOutput) &&
    validateOutcome(value.outcome) &&
    validateReceipt(value.receipt) &&
    validateAuthority(value.authority)
  );
}

function parseEventLine(line) {
  let event;
  try {
    event = JSON.parse(line);
  } catch {
    throw protocolError("EvidenceOps stream contained malformed JSON.");
  }

  if (!isRecord(event)) {
    throw protocolError("EvidenceOps event schema was invalid.");
  }
  if (event.formatVersion !== "evidenceops-event/v1") {
    throw protocolError("EvidenceOps event format version was invalid.");
  }
  if (!isSafeString(event.operationId)) {
    throw protocolError("EvidenceOps event operation ID was invalid.");
  }
  if (!Number.isSafeInteger(event.sequence) || event.sequence <= 0) {
    throw protocolError("EvidenceOps event sequence was invalid.");
  }
  if (!isDateTime(event.occurredAt)) {
    throw protocolError("EvidenceOps event timestamp was invalid.");
  }
  if (!Object.prototype.hasOwnProperty.call(EVENT_KEYS, event.type)) {
    throw protocolError("EvidenceOps event order was invalid.");
  }
  if (!hasOnlyKeys(event, EVENT_KEYS[event.type])) {
    throw protocolError("EvidenceOps event schema was invalid.");
  }

  switch (event.type) {
    case "request.accepted":
      if (!isBoundedCount(event.candidateOutputCount, { positive: true })) {
        throw protocolError("EvidenceOps event schema was invalid.");
      }
      break;
    case "mapper.completed":
      if (!validateMapper(event.mapper, true)) {
        throw protocolError("EvidenceOps event schema was invalid.");
      }
      break;
    case "graph.validated":
      if (
        !isBoundedCount(event.outputCount, { positive: true }) ||
        !isNonnegativeInteger(event.edgeCount)
      ) {
        throw protocolError("EvidenceOps event schema was invalid.");
      }
      break;
    case "revision.applied":
      if (!isBoundedCount(event.retractedOutputCount)) {
        throw protocolError("EvidenceOps event schema was invalid.");
      }
      break;
    case "run.completed":
      if (!validateResult(event.result)) {
        throw protocolError("EvidenceOps result schema was invalid.");
      }
      break;
    case "run.failed":
      if (
        !FAILURE_STAGES.has(event.failedStage) ||
        !FAILURE_REASON_CODES.has(event.reasonCode) ||
        typeof event.retryable !== "boolean" ||
        !validateMapper(event.mapper, false)
      ) {
        throw protocolError("EvidenceOps failure event schema was invalid.");
      }
      break;
  }

  return Object.freeze(event);
}

function runFailureError(event) {
  return protocolError("EvidenceOps run failed.", {
    operationId: event.operationId,
    failedStage: event.failedStage,
    reasonCode: event.reasonCode,
    retryable: event.retryable,
    mapper: Object.freeze({ ...event.mapper }),
  });
}

export async function consumeEvidenceOpsStream(response, onEvent) {
  if (
    response === null ||
    typeof response !== "object" ||
    !response.headers ||
    typeof response.headers.get !== "function"
  ) {
    throw protocolError("EvidenceOps response was invalid.");
  }
  if (onEvent !== undefined && typeof onEvent !== "function") {
    throw protocolError("EvidenceOps event handler was invalid.");
  }

  const responseMediaType = mediaType(response);
  if (responseMediaType !== NDJSON_MEDIA_TYPE) {
    if (isJsonMediaType(responseMediaType) && !response.ok) {
      throw await responseError(response);
    }
    throw protocolError("Unexpected EvidenceOps response type.", {
      status: response.status,
    });
  }
  if (!response.ok) throw await responseError(response);
  if (!response.body || typeof response.body.getReader !== "function") {
    throw protocolError("EvidenceOps stream body was unavailable.");
  }

  const reader = createBodyReader(
    response.body,
    "EvidenceOps stream body was unavailable.",
  );
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  let expectedSequence = 1;
  let expectedOrderIndex = 0;
  let operationId = null;
  let terminalEvent = null;

  const receiveLine = async (line) => {
    if (line.length === 0) {
      throw protocolError("EvidenceOps stream contained malformed JSON.");
    }
    if (line.length > NDJSON_LINE_LIMIT) {
      throw protocolError("EvidenceOps event line was too large.");
    }
    if (terminalEvent !== null) {
      throw protocolError("EvidenceOps stream contained an event after its terminal event.");
    }

    const event = parseEventLine(line);
    if (event.sequence !== expectedSequence) {
      throw protocolError("EvidenceOps event sequence was invalid.");
    }
    if (operationId === null) {
      operationId = event.operationId;
    } else if (event.operationId !== operationId) {
      throw protocolError("EvidenceOps event operation ID changed mid-stream.");
    }

    if (event.type === "run.failed") {
      if (expectedOrderIndex === 0) {
        throw protocolError("EvidenceOps event order was invalid.");
      }
      terminalEvent = event;
    } else {
      if (event.type !== SUCCESS_EVENT_ORDER[expectedOrderIndex]) {
        throw protocolError("EvidenceOps event order was invalid.");
      }
      expectedOrderIndex += 1;
      if (event.type === "run.completed") terminalEvent = event;
    }

    expectedSequence += 1;
    if (onEvent) {
      try {
        await onEvent(event);
      } catch {
        throw protocolError("EvidenceOps event handler failed.");
      }
    }
  };

  const drainCompleteLines = async () => {
    let newlineIndex = buffer.indexOf("\n");
    while (newlineIndex !== -1) {
      let line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      if (line.endsWith("\r")) line = line.slice(0, -1);
      await receiveLine(line);
      newlineIndex = buffer.indexOf("\n");
    }
    if (buffer.length > NDJSON_LINE_LIMIT) {
      throw protocolError("EvidenceOps event line was too large.");
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!(value instanceof Uint8Array)) {
        throw protocolError("EvidenceOps stream returned invalid bytes.");
      }
      try {
        buffer += decoder.decode(value, { stream: true });
      } catch {
        throw protocolError("EvidenceOps stream was not valid UTF-8.");
      }
      await drainCompleteLines();
    }

    try {
      buffer += decoder.decode();
    } catch {
      throw protocolError("EvidenceOps stream was not valid UTF-8.");
    }
    await drainCompleteLines();
    if (buffer.length > 0) {
      let finalLine = buffer;
      buffer = "";
      if (finalLine.endsWith("\r")) finalLine = finalLine.slice(0, -1);
      await receiveLine(finalLine);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // Keep the bounded protocol error as the public failure surface.
    }
    throwIfAborted(error);
    if (error instanceof EvidenceOpsProtocolError) throw error;
    throw protocolError("EvidenceOps stream could not be processed.");
  }

  if (terminalEvent === null) {
    throw protocolError("EvidenceOps stream ended without a terminal event.");
  }
  if (terminalEvent.type === "run.failed") throw runFailureError(terminalEvent);
  return terminalEvent.result;
}

export async function runEvidenceOpsRequest({
  request,
  mode,
  token,
  signal,
  onEvent,
}) {
  const path =
    mode === "vertex-ai"
      ? "/api/evidenceops"
      : mode === "fixture"
        ? "/api/evidenceops/fixture"
        : null;
  if (path === null) {
    throw protocolError("Unsupported EvidenceOps mode.");
  }

  let body;
  try {
    body = JSON.stringify(request);
  } catch {
    throw protocolError("EvidenceOps request could not be encoded.");
  }
  if (typeof body !== "string") {
    throw protocolError("EvidenceOps request could not be encoded.");
  }

  const headers = {
    "Content-Type": "application/json",
    Accept: NDJSON_MEDIA_TYPE,
  };
  if (typeof token === "string" && token.trim() !== "") {
    const safeToken = token.trim();
    if (safeToken.length > 8192) {
      throw protocolError("EvidenceOps access token was invalid.");
    }
    headers.Authorization = `Bearer ${safeToken}`;
  }

  let response;
  try {
    response = await fetch(path, {
      method: "POST",
      headers,
      body,
      signal,
    });
  } catch (error) {
    throwIfAborted(error, signal);
    throw protocolError("EvidenceOps request failed before a stream was received.");
  }

  return consumeEvidenceOpsStream(response, onEvent);
}
