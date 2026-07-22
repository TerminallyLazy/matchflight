const sample = {
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
  correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
  downstreamOutputs: [
    "renewal-email | customer-message | quoted 15% discount",
    "account-note | crm-note | recorded discounted total",
    "forecast-rollup | forecast | included renewal value",
  ],
};

const byId = (id) => {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing EvidenceOps element: ${id}`);
  return element;
};

const elements = {
  form: byId("evidence-form"),
  workflowName: byId("workflow-name"),
  sourceKey: byId("source-key"),
  originalSource: byId("original-source"),
  correctedSource: byId("corrected-source"),
  downstreamOutputs: byId("downstream-outputs"),
  accessToken: byId("access-token"),
  formStatus: byId("form-status"),
  runCheck: byId("run-check"),
  loadSample: byId("load-sample"),
  intakeView: byId("intake-view"),
  resultView: byId("result-view"),
  runtimeLabel: byId("runtime-label"),
  retractedCount: byId("retracted-count"),
  workflowResult: byId("workflow-result"),
  originalDigest: byId("original-digest"),
  correctedDigest: byId("corrected-digest"),
  outputLineage: byId("output-lineage"),
  mapperName: byId("mapper-name"),
  mapperStatus: byId("mapper-status"),
  mapSummary: byId("map-summary"),
  receiptDecision: byId("receipt-decision"),
  receiptReason: byId("receipt-reason"),
  receiptScope: byId("receipt-scope"),
  receiptAuthority: byId("receipt-authority"),
  receiptId: byId("receipt-id"),
  operationDetails: byId("operation-details"),
  operationLog: byId("operation-log"),
  runAnother: byId("run-another"),
  downloadReceipt: byId("download-receipt"),
  inspectLog: byId("inspect-log"),
};

let latestResult = null;

function setRuntime(state, label) {
  const runtime = elements.runtimeLabel.closest(".runtime");
  if (runtime) runtime.dataset.state = state;
  elements.runtimeLabel.textContent = label;
}

function setFormStatus(message, state = "") {
  elements.formStatus.textContent = message;
  elements.formStatus.dataset.state = state;
}

function loadSample() {
  elements.workflowName.value = sample.workflowName;
  elements.sourceKey.value = sample.sourceKey;
  elements.originalSource.value = sample.originalSource;
  elements.correctedSource.value = sample.correctedSource;
  elements.downstreamOutputs.value = sample.downstreamOutputs.join("\n");
  setFormStatus("Sample workflow loaded.");
}

function parseOutputs(value) {
  const lines = value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0 || lines.length > 12) {
    throw new Error("Provide between 1 and 12 downstream outputs.");
  }
  const outputs = lines.map((line, index) => {
    const pieces = line.includes("|")
      ? line.split("|").map((part) => part.trim())
      : line.split(/\s+[—–]\s+/).map((part) => part.trim());
    if (pieces.length === 2) {
      return { outputId: pieces[0], kind: "agent-output", summary: pieces[1] };
    }
    if (pieces.length !== 3 || pieces.some((part) => !part)) {
      throw new Error(`Line ${index + 1} must use: output ID | kind | summary.`);
    }
    return { outputId: pieces[0], kind: pieces[1], summary: pieces[2] };
  });
  if (new Set(outputs.map(({ outputId }) => outputId)).size !== outputs.length) {
    throw new Error("Every downstream output ID must be unique.");
  }
  return outputs;
}

function shortDigest(value) {
  return `${value.slice(0, 12)}…${value.slice(-8)}`;
}

function renderResult(result) {
  latestResult = result;
  setRuntime(
    "ready",
    result.mapper.mode === "vertex-ai"
      ? `Vertex AI completed · ${result.mapper.model}`
      : "Local fixture · deterministic",
  );
  elements.retractedCount.textContent = String(result.outcome.retractedOutputIds.length);
  elements.workflowResult.textContent = `${result.workflowName} · ${result.sourceKey}`;
  elements.originalDigest.textContent = shortDigest(result.revisions.original.semanticDigest);
  elements.originalDigest.title = result.revisions.original.semanticDigest;
  elements.correctedDigest.textContent = shortDigest(result.revisions.corrected.semanticDigest);
  elements.correctedDigest.title = result.revisions.corrected.semanticDigest;
  elements.outputLineage.replaceChildren();

  for (const output of result.outputs) {
    const item = document.createElement("li");
    item.dataset.status = output.status;
    const copy = document.createElement("div");
    const id = document.createElement("strong");
    id.textContent = output.outputId;
    const summary = document.createElement("span");
    summary.textContent = output.summary;
    copy.append(id, summary);
    const status = document.createElement("code");
    status.textContent = output.status;
    item.append(copy, status);
    elements.outputLineage.append(item);
  }

  elements.mapperName.textContent =
    result.mapper.mode === "vertex-ai" ? "Gemini via Vertex AI" : "Local fixture mapper";
  elements.mapperName.title = result.mapper.resolvedModelVersion ?? result.mapper.model;
  elements.mapperStatus.textContent =
    result.mapper.mode === "vertex-ai" ? "Proposed map" : "Fixture proposed map";
  elements.mapSummary.textContent = result.mapSummary;
  elements.receiptDecision.textContent = result.receipt.decision;
  elements.receiptReason.textContent = result.receipt.reasonCodes.join(", ");
  elements.receiptScope.textContent = result.receipt.scope;
  elements.receiptAuthority.textContent = String(result.receipt.financialAuthority);
  elements.receiptId.textContent = result.receipt.receiptId;
  elements.receiptId.title = result.receipt.receiptId;
  elements.operationLog.textContent = JSON.stringify(
    {
      runId: result.runId,
      executedAt: result.executedAt,
      mapper: result.mapper,
      candidateOutputCount: result.outputs.length,
      retractedOutputCount: result.outcome.retractedOutputIds.length,
      rawCustomerTextLogged: result.authority.rawCustomerTextLogged,
      financialAuthority: result.authority.financialAuthority,
    },
    null,
    2,
  );
  elements.operationDetails.open = false;
  elements.intakeView.hidden = true;
  elements.resultView.hidden = false;
  window.scrollTo({ top: 0, behavior: "auto" });
}

async function submitEvidence(event) {
  event.preventDefault();
  if (!elements.form.reportValidity()) return;
  let downstreamOutputs;
  try {
    downstreamOutputs = parseOutputs(elements.downstreamOutputs.value);
  } catch (error) {
    setFormStatus(error instanceof Error ? error.message : String(error), "error");
    return;
  }

  const request = {
    formatVersion: "evidenceops-request/v1",
    workflowName: elements.workflowName.value.trim(),
    sourceKey: elements.sourceKey.value.trim(),
    originalSource: elements.originalSource.value.trim(),
    correctedSource: elements.correctedSource.value.trim(),
    downstreamOutputs,
  };
  if (request.originalSource === request.correctedSource) {
    setFormStatus("Corrected source must differ from the original source.", "error");
    return;
  }

  elements.runCheck.disabled = true;
  elements.runCheck.textContent = "Checking evidence…";
  setFormStatus("Submitting a bounded dependency-map request…");
  const headers = { "Content-Type": "application/json" };
  if (elements.accessToken.value) {
    headers.Authorization = `Bearer ${elements.accessToken.value}`;
  }
  try {
    const response = await fetch("/api/evidenceops", {
      method: "POST",
      headers,
      body: JSON.stringify(request),
    });
    const body = await response.json().catch(() => ({ error: "invalid_response" }));
    if (!response.ok) {
      throw new Error(body.message ?? `EvidenceOps returned HTTP ${response.status}.`);
    }
    renderResult(body);
    setFormStatus("");
  } catch (error) {
    setFormStatus(
      error instanceof Error ? error.message : "EvidenceOps request failed.",
      "error",
    );
  } finally {
    elements.runCheck.disabled = false;
    elements.runCheck.textContent = "Run evidence check";
  }
}

function showIntake() {
  elements.resultView.hidden = true;
  elements.intakeView.hidden = false;
  elements.workflowName.focus();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function downloadReceipt() {
  if (!latestResult) return;
  const blob = new Blob([`${JSON.stringify(latestResult, null, 2)}\n`], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${latestResult.runId}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function inspectRuntime() {
  try {
    const response = await fetch("/health");
    if (!response.ok) throw new Error("health unavailable");
    const health = await response.json();
    if (!health.evidenceOps?.configured) {
      setRuntime("unavailable", "EvidenceOps API unavailable");
      return;
    }
    const label = health.evidenceOps.mode === "vertex-ai"
      ? `Vertex AI configured · ${health.evidenceOps.model}`
      : "Local fixture · deterministic";
    setRuntime("ready", label);
  } catch {
    setRuntime("unavailable", "EvidenceOps API unavailable");
  }
}

elements.form.addEventListener("submit", submitEvidence);
elements.loadSample.addEventListener("click", loadSample);
elements.runAnother.addEventListener("click", showIntake);
elements.downloadReceipt.addEventListener("click", downloadReceipt);
elements.inspectLog.addEventListener("click", () => {
  elements.operationDetails.open = true;
  elements.operationDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

inspectRuntime();
