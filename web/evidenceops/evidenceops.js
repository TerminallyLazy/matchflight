import {
  createExperienceState,
  transitionExperience,
} from "./experience-state.js";
import {
  EvidenceOpsProtocolError,
  inspectEvidenceOpsRuntime,
  runEvidenceOpsRequest,
} from "./evidenceops-client.js";
import {
  SAMPLE_WORKFLOW,
  createRequestFromDraft,
  createWorkflowEditor,
} from "./workflow-editor.js";
import { renderCascade } from "./cascade-renderer.js";
import {
  correctionQueueItems,
  createCorrectionCloseoutRecord,
  demoRemediationArtifacts,
  verifiedDemoArtifactIds,
} from "./correction-review.js";

function mapperCompletion(mode) {
  return mode === "fixture"
    ? "Fixture mapping completed"
    : "Gemini mapping completed";
}

function milestoneCopy(copy, mode) {
  return typeof copy === "function" ? copy(mode) : copy;
}

const MILESTONES = [
  {
    type: "request.accepted",
    elementId: "stage-request",
    waiting: "Waiting for request",
    active: "Receiving request",
    complete: "Request accepted",
    announcement: "Request accepted.",
  },
  {
    type: "mapper.completed",
    elementId: "stage-mapper",
    waiting: "Waiting for mapper",
    active: "Mapper in progress",
    complete: mapperCompletion,
    announcement: (mode) => `${mapperCompletion(mode)}.`,
  },
  {
    type: "graph.validated",
    elementId: "stage-validation",
    waiting: "Waiting for validation",
    active: "Validation in progress",
    complete: "Graph validation completed",
    announcement: "Graph validation completed.",
  },
  {
    type: "revision.applied",
    elementId: "stage-revision",
    waiting: "Waiting for revision",
    active: "Revision in progress",
    complete: "Source revision applied",
    announcement: "Source revision applied.",
  },
];
const MILESTONE_TYPES = new Set(MILESTONES.map(({ type }) => type));

function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing EvidenceOps element: ${id}`);
  return element;
}

const elements = {
  runtime: byId("runtime-label").closest(".runtime"),
  runtimeLabel: byId("runtime-label"),
  readyView: byId("ready-view"),
  runningView: byId("running-view"),
  errorView: byId("error-view"),
  editorView: byId("editor-view"),
  resultView: byId("result-view"),
  runLiveSample: byId("run-live-sample"),
  openEditor: byId("open-editor"),
  form: byId("evidence-form"),
  runCustomLive: byId("run-custom-live"),
  closeEditor: byId("close-editor"),
  workflowName: byId("workflow-name"),
  accessToken: byId("access-token"),
  errorTitle: byId("error-title"),
  errorMessage: byId("error-message"),
  errorOperation: byId("error-operation"),
  retryLive: byId("retry-live"),
  editAfterError: byId("edit-after-error"),
  runFixtureAfterError: byId("run-fixture-after-error"),
  announcement: byId("experience-announcement"),
  cascadePanel: byId("cascade-panel"),
  cascadeTitle: byId("cascade-title"),
  skipCascade: byId("skip-cascade"),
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
  correctionReviewPanel: byId("correction-review-title").closest(".correction-review-panel"),
  correctionReviewKicker: byId("correction-review-kicker"),
  correctionReviewTitle: byId("correction-review-title"),
  correctionReviewCopy: byId("correction-review-copy"),
  correctionQueue: byId("correction-queue"),
  correctionReviewStatus: byId("correction-review-status"),
  correctionReviewBoundary: byId("correction-review-boundary"),
  downloadHumanReview: byId("download-human-review"),
  operationDetails: byId("operation-details"),
  operationLog: byId("operation-log"),
  runAnother: byId("run-another"),
  downloadReceipt: byId("download-receipt"),
  inspectLog: byId("inspect-log"),
  stages: new Map(
    MILESTONES.map((milestone) => [milestone.type, byId(milestone.elementId)]),
  ),
};

let state = createExperienceState();
let runtime = null;
let editor = null;
let currentDraft = structuredClone(SAMPLE_WORKFLOW);
let lastRequest = null;
let lastResult = null;
let runGeneration = 0;
let activeRun = null;
let activeCascade = null;
let cascadeGeneration = 0;
let receiptUrl = null;
let humanReviewUrl = null;
let activeDemoArtifacts = null;
let healthGeneration = 0;
let activeHealthCheck = null;

function announce(message) {
  elements.announcement.textContent = message;
}

function setRuntimeLabel(label, status) {
  elements.runtimeLabel.textContent = label;
  if (elements.runtime) elements.runtime.dataset.state = status;
}

function renderRuntime() {
  if (
    (state.view === "cascade" || state.view === "complete") &&
    lastResult?.mapper?.mode
  ) {
    setRuntimeLabel(
      lastResult.mapper.mode === "vertex-ai"
        ? "Vertex AI completed"
        : "Local fixture · deterministic",
      "completed",
    );
    return;
  }
  if (state.view === "checking") {
    setRuntimeLabel("Checking EvidenceOps runtime", "checking");
    return;
  }
  if (runtime?.configured === true && runtime.mode === "vertex-ai") {
    setRuntimeLabel("Vertex AI configured", "configured");
    return;
  }
  if (runtime?.configured === true && runtime.mode === "fixture") {
    setRuntimeLabel("Fixture configured", "configured");
    return;
  }
  setRuntimeLabel("Live service unavailable", "unavailable");
}

function configuredMode() {
  if (runtime?.configured !== true) return null;
  return runtime.mode === "vertex-ai" || runtime.mode === "fixture"
    ? runtime.mode
    : null;
}

function renderStages() {
  const complete = new Set(state.completedStages);
  const activeIndex =
    state.view === "running" && complete.size > 0 && complete.size < MILESTONES.length
      ? complete.size
      : -1;

  MILESTONES.forEach((milestone, index) => {
    const stage = elements.stages.get(milestone.type);
    const status = stage.querySelector(".running-stage__status");
    const stageState = complete.has(milestone.type)
      ? "complete"
      : index === activeIndex
        ? "active"
        : "waiting";
    stage.dataset.state = stageState;
    status.textContent = milestoneCopy(milestone[stageState], state.mode);
  });
}

function safeOperationId(value) {
  return typeof value === "string" && /^[a-zA-Z0-9._:-]{1,200}$/.test(value)
    ? value
    : null;
}

function boundedFailure(error) {
  const operationId = safeOperationId(error?.operationId);
  let message = "The evidence check could not be completed.";

  if (error instanceof EvidenceOpsProtocolError) {
    switch (error.reasonCode) {
      case "MAPPER_UNAVAILABLE":
        message = "The evidence mapper was unavailable. You can retry or choose an explicit recovery path.";
        break;
      case "UNSAFE_PROPOSAL_BLOCKED":
        message = "MatchFlight rejected the proposed dependency graph before applying a revision.";
        break;
      case "REVISION_REJECTED":
        message = "MatchFlight could not apply the correction revision.";
        break;
      default:
        message = "The EvidenceOps service returned a bounded protocol failure.";
    }
  }

  return new EvidenceOpsProtocolError(
    message,
    operationId === null ? {} : { operationId },
  );
}

function renderError() {
  const message =
    state.error instanceof Error
      ? state.error.message
      : "The EvidenceOps service is unavailable.";
  const operationId =
    safeOperationId(state.operationId) ?? safeOperationId(state.error?.operationId);
  elements.errorMessage.textContent = message;
  elements.errorOperation.textContent = operationId
    ? `Operation: ${operationId}`
    : "Operation: not available";
  const fixtureAvailable = runtime?.fixtureAvailable === true;
  elements.retryLive.disabled = false;
  elements.runFixtureAfterError.hidden = !fixtureAvailable;
  elements.runFixtureAfterError.disabled = !fixtureAvailable;
}

function renderExperience() {
  const readyVisible = state.view === "checking" || state.view === "ready";
  elements.readyView.hidden = !readyVisible;
  elements.runningView.hidden = state.view !== "running";
  elements.errorView.hidden = state.view !== "error";
  elements.editorView.hidden = state.view !== "editing";
  elements.resultView.hidden = state.view !== "cascade" && state.view !== "complete";
  elements.cascadePanel.hidden = state.view !== "cascade" && state.view !== "complete";
  elements.skipCascade.hidden = state.view !== "cascade";

  const mode = configuredMode();
  elements.runLiveSample.disabled = state.view !== "ready" || mode === null;
  elements.openEditor.disabled = state.view !== "ready" || mode === null;
  elements.runCustomLive.disabled = state.view !== "editing" || mode === null;
  elements.runAnother.disabled = state.view !== "complete";

  renderRuntime();
  renderStages();
  if (state.view === "error") renderError();
}

function replaceEditor(initialDraft) {
  editor?.destroy();
  currentDraft = structuredClone(initialDraft);
  editor = createWorkflowEditor({
    root: elements.editorView,
    initialDraft: structuredClone(currentDraft),
    onChange(draft) {
      currentDraft = structuredClone(draft);
    },
  });
}

function draftFromRequest(request) {
  return {
    workflowName: request.workflowName,
    sourceKey: request.sourceKey,
    originalSource: request.originalSource,
    correctedSource: request.correctedSource,
    outputs: request.downstreamOutputs.map((output) => ({ ...output })),
  };
}

function openWorkflowEditor({ preserveLastRequest = false } = {}) {
  if (preserveLastRequest && lastRequest !== null) {
    replaceEditor(draftFromRequest(lastRequest));
  }
  elements.accessToken.value = "";
  state = transitionExperience(state, { type: "OPEN_EDITOR" });
  renderExperience();
  announce(
    preserveLastRequest && lastRequest !== null
      ? "Workflow editor opened with the last request."
      : "Custom workflow editor opened.",
  );
  elements.workflowName.focus();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function revokeReceiptUrl() {
  if (receiptUrl !== null) {
    URL.revokeObjectURL(receiptUrl);
    receiptUrl = null;
  }
  elements.downloadReceipt.removeAttribute("href");
  elements.downloadReceipt.removeAttribute("download");
  elements.downloadReceipt.setAttribute("aria-disabled", "true");
}

function replaceReceipt(result) {
  revokeReceiptUrl();
  const blob = new Blob([`${JSON.stringify(result, null, 2)}\n`], {
    type: "application/json",
  });
  receiptUrl = URL.createObjectURL(blob);
  elements.downloadReceipt.href = receiptUrl;
  elements.downloadReceipt.download = `${result.runId.replace(/[^a-zA-Z0-9._-]/g, "-")}.json`;
  elements.downloadReceipt.setAttribute("aria-disabled", "false");
}

function revokeHumanReviewUrl() {
  if (humanReviewUrl !== null) {
    URL.revokeObjectURL(humanReviewUrl);
    humanReviewUrl = null;
  }
  elements.downloadHumanReview.removeAttribute("href");
  elements.downloadHumanReview.removeAttribute("download");
  elements.downloadHumanReview.setAttribute("aria-disabled", "true");
}

function updateHumanReview(result) {
  const items = correctionQueueItems(result);
  let confirmedOutputIds;
  if (activeDemoArtifacts === null) {
    for (const input of elements.correctionQueue.querySelectorAll("input")) {
      input.closest("li").dataset.state = input.checked ? "confirmed" : "pending";
      input.closest("li").querySelector("code").textContent = input.checked
        ? "Remediation confirmed"
        : "Awaiting human remediation";
    }
    confirmedOutputIds = [...elements.correctionQueue.querySelectorAll(
      'li[data-state="confirmed"]',
    )].map((item) => item.dataset.outputId);
  } else {
    const currentContentById = new Map(
      [...elements.correctionQueue.querySelectorAll("li")].map((item) => [
        item.dataset.outputId,
        item.querySelector("[data-demo-content]")?.textContent,
      ]),
    );
    confirmedOutputIds = verifiedDemoArtifactIds(
      [...activeDemoArtifacts.values()],
      currentContentById,
    );
    const confirmed = new Set(confirmedOutputIds);
    for (const item of elements.correctionQueue.querySelectorAll("li")) {
      item.dataset.state = confirmed.has(item.dataset.outputId) ? "confirmed" : "pending";
    }
  }

  revokeHumanReviewUrl();
  if (items.length === 0) {
    elements.correctionReviewStatus.textContent = "No affected outputs require human remediation.";
    return;
  }
  elements.correctionReviewStatus.textContent =
    activeDemoArtifacts === null
      ? `${confirmedOutputIds.length} of ${items.length} remediations confirmed`
      : `${confirmedOutputIds.length} of ${items.length} synthetic artifacts corrected`;
  if (confirmedOutputIds.length !== items.length) return;

  try {
    const record = createCorrectionCloseoutRecord(
      result,
      confirmedOutputIds,
      new Date().toISOString(),
      activeDemoArtifacts === null
        ? "operator_attestation"
        : "internal_demo_sandbox",
    );
    const blob = new Blob([`${JSON.stringify(record, null, 2)}\n`], {
      type: "application/json",
    });
    humanReviewUrl = URL.createObjectURL(blob);
    elements.downloadHumanReview.href = humanReviewUrl;
    elements.downloadHumanReview.download =
      `${result.runId.replace(/[^a-zA-Z0-9._-]/g, "-")}-correction-closeout.json`;
    elements.downloadHumanReview.setAttribute("aria-disabled", "false");
    elements.correctionReviewStatus.textContent =
      activeDemoArtifacts === null
        ? `All ${items.length} remediations confirmed by the operator`
        : `All ${items.length} synthetic artifacts corrected and verified here`;
  } catch {
    elements.correctionReviewStatus.textContent = "Correction closeout export is unavailable.";
  }
}

function renderHumanReview(result, request) {
  revokeHumanReviewUrl();
  elements.correctionQueue.replaceChildren();
  const items = correctionQueueItems(result);
  const demoArtifacts = demoRemediationArtifacts(request, result);
  const demoMode = items.length > 0 && demoArtifacts.length === items.length;
  activeDemoArtifacts = demoMode
    ? new Map(demoArtifacts.map((artifact) => [artifact.outputId, artifact]))
    : null;
  elements.correctionReviewPanel.dataset.mode = demoMode ? "demo" : "operator";
  elements.correctionReviewKicker.textContent = demoMode
    ? "Internal demo workspace / 03"
    : "Human remediation / 03";
  elements.correctionReviewTitle.textContent = demoMode
    ? "Repair the affected work"
    : "Confirm external remediation";
  elements.correctionReviewCopy.textContent = demoMode
    ? "This synthetic workspace makes the correction visible end to end. Apply the corrected version to each affected artifact; MatchFlight verifies the exact demo state before enabling the closeout."
    : "MatchFlight does not change external systems. After a person remediates each item where it lives, confirm it here to export a bounded closeout record.";
  elements.correctionReviewBoundary.textContent = demoMode
    ? "Internal demonstration only. These synthetic artifacts are not customer, pilot, revenue, or external-system evidence."
    : "Operator attestation only. MatchFlight neither performs nor verifies the external remediation.";
  elements.downloadHumanReview.textContent = demoMode
    ? "Download demo closeout JSON"
    : "Download correction closeout JSON";
  elements.correctionQueue.setAttribute(
    "aria-label",
    demoMode ? "Synthetic remediation workspace" : "Human correction queue",
  );

  for (const output of items) {
    const item = document.createElement("li");
    item.dataset.state = "pending";
    item.dataset.outputId = output.outputId;
    if (demoMode) {
      const artifact = activeDemoArtifacts.get(output.outputId);
      const article = document.createElement("article");
      const heading = document.createElement("div");
      const identity = document.createElement("div");
      const id = document.createElement("strong");
      const label = document.createElement("span");
      const status = document.createElement("code");
      const content = document.createElement("p");
      const button = document.createElement("button");
      article.className = "demo-artifact";
      heading.className = "demo-artifact__heading";
      content.className = "demo-artifact__content";
      content.dataset.demoContent = "";
      button.className = "button button--quiet";
      button.type = "button";
      button.dataset.demoAction = "apply-correction";
      button.dataset.outputId = output.outputId;
      id.textContent = output.outputId;
      label.textContent = `${artifact.label} · synthetic`;
      status.textContent = "Needs correction";
      content.textContent = artifact.stale;
      button.textContent = "Apply corrected sandbox version";
      button.setAttribute(
        "aria-label",
        `Apply corrected sandbox version to ${output.outputId}`,
      );
      identity.append(id, label);
      heading.append(identity, status);
      article.append(heading, content, button);
      item.append(article);
      elements.correctionQueue.append(item);
      continue;
    }

    const label = document.createElement("label");
    const input = document.createElement("input");
    const copy = document.createElement("span");
    const id = document.createElement("strong");
    const summary = document.createElement("span");
    const status = document.createElement("code");
    input.type = "checkbox";
    input.dataset.outputId = output.outputId;
    input.setAttribute(
      "aria-label",
      `Confirm external remediation for ${output.outputId}`,
    );
    id.textContent = output.outputId;
    summary.textContent = output.summary;
    status.textContent = "Awaiting human remediation";
    copy.append(id, summary);
    label.append(input, copy, status);
    item.append(label);
    elements.correctionQueue.append(item);
  }
  updateHumanReview(result);
}

function shortDigest(value) {
  return `${value.slice(0, 12)}…${value.slice(-8)}`;
}

function renderValidatedResult(result, request) {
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
    const summary = document.createElement("span");
    const status = document.createElement("code");
    id.textContent = output.outputId;
    summary.textContent = output.summary;
    status.textContent = output.status;
    copy.append(id, summary);
    item.append(copy, status);
    elements.outputLineage.append(item);
  }

  const vertexCompleted = result.mapper.mode === "vertex-ai";
  elements.mapperName.textContent = vertexCompleted
    ? "Gemini via Vertex AI"
    : "Explicit local fixture mapper";
  elements.mapperName.title = result.mapper.resolvedModelVersion ?? result.mapper.model;
  elements.mapperStatus.textContent = vertexCompleted
    ? "Proposed map"
    : "Fixture proposed map";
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
  renderHumanReview(result, request);
  replaceReceipt(result);
}

function revealCascade(run, request, result) {
  lastResult = result;
  state = transitionExperience(state, { type: "RUN_COMPLETED", result });
  renderValidatedResult(result, request);
  renderExperience();

  activeCascade?.cleanup();
  const generation = run.generation;
  cascadeGeneration = generation;
  let finished = false;
  activeCascade = renderCascade({
    root: elements.cascadePanel,
    request,
    result,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    onComplete() {
      if (
        finished ||
        cascadeGeneration !== generation ||
        state.view !== "cascade"
      ) {
        return;
      }
      finished = true;
      state = transitionExperience(state, { type: "CASCADE_FINISHED" });
      renderExperience();
      announce("Correction cascade complete. The validated receipt is ready.");
    },
  });
  elements.cascadeTitle.focus();
  window.scrollTo({ top: 0, behavior: "auto" });
}

function isCurrentRun(run) {
  return activeRun === run && !run.controller.signal.aborted;
}

function receiveMilestone(run, event) {
  if (!isCurrentRun(run)) return;

  if (event.type === "request.accepted") {
    if (run.operationId !== null && run.operationId !== event.operationId) return;
    run.operationId = event.operationId;
  } else if (run.operationId === null || run.operationId !== event.operationId) {
    return;
  }

  if (!MILESTONE_TYPES.has(event.type)) return;
  if (run.announced.has(event.type)) return;
  state = transitionExperience(state, {
    type: "MILESTONE_RECEIVED",
    event,
  });
  run.announced.add(event.type);
  renderExperience();
  const milestone = MILESTONES.find(({ type }) => type === event.type);
  announce(milestoneCopy(milestone.announcement, state.mode));
}

function isCurrentHealthCheck(check) {
  return activeHealthCheck === check &&
    activeHealthCheck.generation === check.generation &&
    !check.controller.signal.aborted;
}

function healthUnavailableFailure() {
  return new EvidenceOpsProtocolError(
    "The live EvidenceOps service is unavailable.",
  );
}

async function checkRuntime({ focusReady = false } = {}) {
  activeHealthCheck?.controller.abort();
  const check = {
    generation: ++healthGeneration,
    controller: new AbortController(),
  };
  activeHealthCheck = check;
  elements.accessToken.value = "";
  state = transitionExperience(state, { type: "HEALTH_CHECK_STARTED" });
  renderExperience();
  announce("Checking EvidenceOps runtime.");

  try {
    const inspected = await inspectEvidenceOpsRuntime({
      signal: check.controller.signal,
    });
    if (!isCurrentHealthCheck(check)) return;
    activeHealthCheck = null;
    runtime = inspected;
    state = inspected.configured === true
      ? transitionExperience(state, { type: "HEALTH_READY", runtime })
      : transitionExperience(state, {
          type: "HEALTH_UNAVAILABLE",
          error: healthUnavailableFailure(),
        });
  } catch {
    if (!isCurrentHealthCheck(check)) return;
    activeHealthCheck = null;
    if (runtime?.configured !== false) runtime = null;
    state = transitionExperience(state, {
      type: "HEALTH_UNAVAILABLE",
      error: healthUnavailableFailure(),
    });
  }

  renderExperience();
  if (state.view === "ready") {
    announce("EvidenceOps runtime ready.");
    if (focusReady) elements.runLiveSample.focus();
    return;
  }
  announce("EvidenceOps runtime unavailable. Recovery choices are available.");
  elements.errorTitle.focus();
}

async function runRequest(request, mode) {
  activeRun?.controller.abort();
  activeCascade?.cleanup();
  activeCascade = null;
  cascadeGeneration = 0;
  revokeReceiptUrl();
  revokeHumanReviewUrl();
  activeDemoArtifacts = null;
  lastResult = null;
  lastRequest = structuredClone(request);

  const run = {
    generation: ++runGeneration,
    controller: new AbortController(),
    operationId: null,
    announced: new Set(),
  };
  activeRun = run;
  state = transitionExperience(state, { type: "RUN_STARTED", mode });
  renderExperience();
  announce("Evidence check started. Waiting for the service to accept the request.");
  window.scrollTo({ top: 0, behavior: "auto" });

  let token = mode === "vertex-ai" ? elements.accessToken.value : "";
  try {
    const requestPromise = runEvidenceOpsRequest({
      request: lastRequest,
      mode,
      token,
      signal: run.controller.signal,
      onEvent(event) {
        receiveMilestone(run, event);
      },
    });
    elements.accessToken.value = "";
    token = "";
    const result = await requestPromise;
    if (!isCurrentRun(run)) return;
    const runningState = state;
    try {
      revealCascade(run, lastRequest, result);
    } catch (error) {
      state = runningState;
      throw error;
    }
    activeRun = null;
  } catch (error) {
    elements.accessToken.value = "";
    token = "";
    if (!isCurrentRun(run)) return;
    activeCascade?.cleanup();
    activeCascade = null;
    cascadeGeneration = 0;
    revokeReceiptUrl();
    revokeHumanReviewUrl();
    activeDemoArtifacts = null;
    lastResult = null;
    activeRun = null;
    const failure = boundedFailure(error);
    state = transitionExperience(state, { type: "RUN_FAILED", error: failure });
    renderExperience();
    announce("Evidence check failed. Recovery choices are available.");
    elements.errorTitle.focus();
    window.scrollTo({ top: 0, behavior: "auto" });
  }
}

function runConfiguredRequest(request) {
  const mode = configuredMode();
  if (mode === null) return;
  void runRequest(request, mode);
}

elements.runLiveSample.addEventListener("click", () => {
  runConfiguredRequest(createRequestFromDraft(structuredClone(SAMPLE_WORKFLOW)));
});
elements.openEditor.addEventListener("click", () => openWorkflowEditor());
elements.form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!editor.reportValidity()) return;
  runConfiguredRequest(editor.request());
});
elements.closeEditor.addEventListener("click", () => {
  elements.accessToken.value = "";
  if (runtime?.configured === true) {
    state = transitionExperience(state, { type: "RESET_READY" });
    renderExperience();
    announce("Sample workflow ready.");
    elements.runLiveSample.focus();
  } else {
    void checkRuntime({ focusReady: true });
  }
});
elements.retryLive.addEventListener("click", () => {
  if (lastRequest !== null) {
    void runRequest(lastRequest, "vertex-ai");
  } else {
    void checkRuntime({ focusReady: true });
  }
});
elements.editAfterError.addEventListener("click", () => {
  openWorkflowEditor({ preserveLastRequest: true });
});
elements.runFixtureAfterError.addEventListener("click", () => {
  if (runtime?.fixtureAvailable === true) {
    const request = lastRequest ?? createRequestFromDraft(
      structuredClone(SAMPLE_WORKFLOW),
    );
    void runRequest(request, "fixture");
  }
});
elements.skipCascade.addEventListener("click", () => activeCascade?.finish());
elements.runAnother.addEventListener("click", () => {
  activeCascade?.cleanup();
  activeCascade = null;
  cascadeGeneration = 0;
  revokeReceiptUrl();
  revokeHumanReviewUrl();
  activeDemoArtifacts = null;
  lastRequest = null;
  lastResult = null;
  if (runtime?.configured === true) {
    state = transitionExperience(state, { type: "RESET_READY" });
    renderExperience();
    announce("Ready for another evidence check.");
    elements.runLiveSample.focus();
  } else {
    void checkRuntime({ focusReady: true });
  }
  window.scrollTo({ top: 0, behavior: "auto" });
});
elements.downloadReceipt.addEventListener("click", (event) => {
  if (receiptUrl === null) event.preventDefault();
});
elements.correctionQueue.addEventListener("click", (event) => {
  const button = event.target.closest?.('button[data-demo-action="apply-correction"]');
  if (!button || lastResult === null || activeDemoArtifacts === null) return;
  const artifact = activeDemoArtifacts.get(button.dataset.outputId);
  const item = button.closest("li");
  const content = item?.querySelector("[data-demo-content]");
  const status = item?.querySelector("code");
  if (!artifact || !item || !content || !status) return;
  content.textContent = artifact.corrected;
  if (content.textContent !== artifact.corrected) return;
  item.dataset.state = "confirmed";
  status.textContent = "Corrected + verified";
  button.disabled = true;
  button.textContent = "Correction applied";
  button.setAttribute("aria-label", `Correction applied to ${artifact.outputId}`);
  updateHumanReview(lastResult);
  announce(`${artifact.label} corrected in the internal demo workspace.`);
});
elements.correctionQueue.addEventListener("change", () => {
  if (lastResult === null) return;
  updateHumanReview(lastResult);
});
elements.downloadHumanReview.addEventListener("click", (event) => {
  if (humanReviewUrl === null) event.preventDefault();
});
elements.inspectLog.addEventListener("click", () => {
  elements.operationDetails.open = true;
  elements.operationDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

window.addEventListener("beforeunload", () => {
  activeHealthCheck?.controller.abort();
  activeRun?.controller.abort();
  activeCascade?.cleanup();
  editor?.destroy();
  elements.accessToken.value = "";
  revokeReceiptUrl();
  revokeHumanReviewUrl();
  activeDemoArtifacts = null;
});

async function initialize() {
  replaceEditor(structuredClone(SAMPLE_WORKFLOW));
  renderExperience();
  await checkRuntime();
}

void initialize();
