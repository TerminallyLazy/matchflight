const IDENTIFIER_PATTERN = /^[a-zA-Z0-9._:-]+$/;
const MAX_OUTPUTS = 12;

export const SAMPLE_WORKFLOW = Object.freeze({
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
  correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
  outputs: Object.freeze([
    Object.freeze({
      outputId: "renewal-email",
      kind: "customer-message",
      summary: "Quoted 15% discount",
    }),
    Object.freeze({
      outputId: "account-note",
      kind: "crm-note",
      summary: "Recorded discounted total",
    }),
    Object.freeze({
      outputId: "forecast-rollup",
      kind: "forecast",
      summary: "Included renewal value",
    }),
  ]),
});

export function createDefaultOutput() {
  return { outputId: "", kind: "agent-output", summary: "" };
}

function requireDraftObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} is required.`);
  }
  return value;
}

function boundedString(value, label, maximum) {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${label} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maximum) {
    throw new Error(`${label} must be ${maximum} characters or fewer.`);
  }
  return trimmed;
}

function identifier(value, label) {
  const trimmed = boundedString(value, label, 128);
  if (!IDENTIFIER_PATTERN.test(trimmed)) {
    throw new Error(`${label} must be a valid identifier.`);
  }
  return trimmed;
}

export function createRequestFromDraft(draft) {
  const candidate = requireDraftObject(draft, "Workflow draft");
  const workflowName = boundedString(candidate.workflowName, "Workflow name", 120);
  const sourceKey = identifier(candidate.sourceKey, "Source key");
  const originalSource = boundedString(
    candidate.originalSource,
    "Original source",
    10_000,
  );
  const correctedSource = boundedString(
    candidate.correctedSource,
    "Corrected source",
    10_000,
  );

  if (!Array.isArray(candidate.outputs) ||
      candidate.outputs.length < 1 ||
      candidate.outputs.length > MAX_OUTPUTS) {
    throw new Error("Provide between 1 and 12 downstream outputs.");
  }

  const downstreamOutputs = candidate.outputs.map((output, index) => {
    const row = requireDraftObject(output, `Output ${index + 1}`);
    return {
      outputId: identifier(row.outputId, `Output ID ${index + 1}`),
      kind: boundedString(row.kind, `Output kind ${index + 1}`, 80),
      summary: boundedString(row.summary, `Output summary ${index + 1}`, 500),
    };
  });

  if (correctedSource === originalSource) {
    throw new Error("Corrected source must differ from the original source.");
  }

  const outputIds = downstreamOutputs.map(({ outputId }) => outputId);
  if (new Set(outputIds).size !== outputIds.length) {
    throw new Error("Downstream output IDs must be unique.");
  }

  return {
    formatVersion: "evidenceops-request/v1",
    workflowName,
    sourceKey,
    originalSource,
    correctedSource,
    downstreamOutputs,
  };
}

function cloneOutputRows(outputs) {
  if (!Array.isArray(outputs)) {
    throw new TypeError("Outputs must be an array.");
  }
  return outputs.map((output) => ({
    ...requireDraftObject(output, "Output row"),
  }));
}

export function moveOutput(outputs, index, direction) {
  const moved = cloneOutputRows(outputs);
  if (!Number.isInteger(index) || (direction !== -1 && direction !== 1)) {
    return moved;
  }
  const target = index + direction;
  if (index < 0 || index >= moved.length || target < 0 || target >= moved.length) {
    return moved;
  }
  [moved[index], moved[target]] = [moved[target], moved[index]];
  return moved;
}

function findById(root, id) {
  const element = root.id === id ? root : root.querySelector(`#${id}`);
  if (!element) throw new Error(`Missing workflow editor element: ${id}`);
  return element;
}

function editableString(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function editableDraft(initialDraft) {
  const source = requireDraftObject(initialDraft, "Initial workflow draft");
  const suppliedOutputs = Array.isArray(source.outputs) ? source.outputs : [];
  if (suppliedOutputs.length > MAX_OUTPUTS) {
    throw new Error("Initial workflow cannot exceed 12 downstream outputs.");
  }
  const outputs = suppliedOutputs.length > 0
    ? suppliedOutputs.map((output) => {
      const row = requireDraftObject(output, "Initial output row");
      return {
        outputId: editableString(row.outputId),
        kind: editableString(row.kind, "agent-output"),
        summary: editableString(row.summary),
      };
    })
    : [createDefaultOutput()];

  return {
    workflowName: editableString(source.workflowName),
    sourceKey: editableString(source.sourceKey),
    originalSource: editableString(source.originalSource),
    correctedSource: editableString(source.correctedSource),
    outputs,
  };
}

export function createWorkflowEditor({
  root,
  initialDraft = SAMPLE_WORKFLOW,
  onChange = () => {},
} = {}) {
  if (!root || typeof root.querySelector !== "function" || !root.ownerDocument) {
    throw new Error("A workflow editor root is required.");
  }
  if (typeof onChange !== "function") {
    throw new TypeError("Workflow editor onChange must be a function.");
  }

  const document = root.ownerDocument;
  const AbortControllerClass = document.defaultView?.AbortController ?? AbortController;
  const listeners = new AbortControllerClass();
  const listenerOptions = { signal: listeners.signal };
  const elements = {
    form: findById(root, "evidence-form"),
    workflowName: findById(root, "workflow-name"),
    sourceKey: findById(root, "source-key"),
    originalSource: findById(root, "original-source"),
    correctedSource: findById(root, "corrected-source"),
    addOutput: findById(root, "add-output"),
    outputRows: findById(root, "output-rows"),
    status: findById(root, "editor-status"),
    clear: findById(root, "clear-workflow"),
  };
  let outputs;

  function setStatus(message, state = "") {
    elements.status.textContent = message;
    elements.status.dataset.state = state;
  }

  function outputInput({ index, field, label, value, maximum, pattern }) {
    const wrapper = document.createElement("label");
    const labelText = document.createElement("span");
    const input = document.createElement("input");
    labelText.textContent = label;
    input.id = `output-${index + 1}-${field}`;
    input.name = `outputs[${index}][${field}]`;
    input.value = value;
    input.required = true;
    input.maxLength = maximum;
    input.dataset.outputField = field;
    input.dataset.outputIndex = String(index);
    if (pattern) input.pattern = pattern;
    wrapper.htmlFor = input.id;
    wrapper.append(labelText, input);
    return wrapper;
  }

  function actionButton({ index, action, name, symbol, disabled }) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button output-row__action";
    button.dataset.outputAction = action;
    button.dataset.outputIndex = String(index);
    button.setAttribute("aria-label", name);
    button.title = name;
    button.textContent = symbol;
    button.disabled = disabled;
    return button;
  }

  function renderOutputs() {
    const fragment = document.createDocumentFragment();
    outputs.forEach((output, index) => {
      const row = document.createElement("div");
      const fields = document.createElement("div");
      const actions = document.createElement("div");
      row.className = "output-row";
      row.dataset.outputIndex = String(index);
      fields.className = "output-row__fields";
      actions.className = "output-row__actions";
      actions.setAttribute("role", "group");
      actions.setAttribute("aria-label", `Actions for output ${index + 1}`);

      fields.append(
        outputInput({
          index,
          field: "outputId",
          label: "Output ID",
          value: output.outputId,
          maximum: 128,
          pattern: "[a-zA-Z0-9._:-]+",
        }),
        outputInput({
          index,
          field: "kind",
          label: "Kind",
          value: output.kind,
          maximum: 80,
        }),
        outputInput({
          index,
          field: "summary",
          label: "Summary",
          value: output.summary,
          maximum: 500,
        }),
      );
      actions.append(
        actionButton({
          index,
          action: "up",
          name: "Move output up",
          symbol: "↑",
          disabled: index === 0,
        }),
        actionButton({
          index,
          action: "down",
          name: "Move output down",
          symbol: "↓",
          disabled: index === outputs.length - 1,
        }),
        actionButton({
          index,
          action: "remove",
          name: "Remove output",
          symbol: "×",
          disabled: outputs.length === 1,
        }),
      );
      row.append(fields, actions);
      fragment.append(row);
    });
    elements.outputRows.replaceChildren(fragment);
  }

  function readOutputs() {
    return Array.from(elements.outputRows.children).map((row) => {
      const values = createDefaultOutput();
      for (const input of row.querySelectorAll("[data-output-field]")) {
        if (input.dataset.outputField in values) {
          values[input.dataset.outputField] = input.value;
        }
      }
      return values;
    });
  }

  function draft() {
    return {
      workflowName: elements.workflowName.value,
      sourceKey: elements.sourceKey.value,
      originalSource: elements.originalSource.value,
      correctedSource: elements.correctedSource.value,
      outputs: readOutputs(),
    };
  }

  function notifyChange() {
    onChange(draft());
  }

  function focusAction(index, action) {
    const button = elements.outputRows.querySelector(
      `[data-output-action="${action}"][data-output-index="${index}"]`,
    );
    button?.focus();
  }

  function addOutput() {
    outputs = readOutputs();
    if (outputs.length >= MAX_OUTPUTS) {
      setStatus("A workflow can include at most 12 downstream outputs.", "error");
      return false;
    }
    outputs.push(createDefaultOutput());
    renderOutputs();
    setStatus(`Output ${outputs.length} added.`);
    notifyChange();
    elements.outputRows
      .querySelector(`[data-output-index="${outputs.length - 1}"][data-output-field="outputId"]`)
      ?.focus();
    return true;
  }

  function clear() {
    elements.workflowName.value = "";
    elements.sourceKey.value = "";
    elements.originalSource.value = "";
    elements.correctedSource.value = "";
    outputs = [createDefaultOutput()];
    renderOutputs();
    setStatus("Workflow cleared. Complete the required fields before running.");
    notifyChange();
    elements.workflowName.focus();
  }

  function request() {
    return createRequestFromDraft(draft());
  }

  function reportValidity() {
    if (!elements.form.reportValidity()) {
      setStatus(
        "Complete every required field using the shown limits and identifier format.",
        "error",
      );
      return false;
    }
    try {
      request();
      setStatus("");
      return true;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Workflow is invalid.", "error");
      return false;
    }
  }

  const startingDraft = editableDraft(initialDraft);
  elements.workflowName.value = startingDraft.workflowName;
  elements.sourceKey.value = startingDraft.sourceKey;
  elements.originalSource.value = startingDraft.originalSource;
  elements.correctedSource.value = startingDraft.correctedSource;
  outputs = startingDraft.outputs;
  renderOutputs();

  for (const field of [
    elements.workflowName,
    elements.sourceKey,
    elements.originalSource,
    elements.correctedSource,
  ]) {
    field.addEventListener("input", () => {
      setStatus("");
      notifyChange();
    }, listenerOptions);
  }

  elements.outputRows.addEventListener("input", (event) => {
    const input = event.target;
    const index = Number(input?.dataset?.outputIndex);
    const field = input?.dataset?.outputField;
    if (!Number.isInteger(index) || !["outputId", "kind", "summary"].includes(field)) {
      return;
    }
    outputs = readOutputs();
    setStatus("");
    notifyChange();
  }, listenerOptions);

  elements.outputRows.addEventListener("click", (event) => {
    const button = event.target?.closest?.("button[data-output-action]");
    if (!button || !elements.outputRows.contains(button)) return;
    const index = Number(button.dataset.outputIndex);
    const action = button.dataset.outputAction;
    if (!Number.isInteger(index)) return;
    outputs = readOutputs();

    if (action === "remove") {
      if (outputs.length <= 1 || index < 0 || index >= outputs.length) return;
      outputs.splice(index, 1);
      renderOutputs();
      setStatus(`Output ${index + 1} removed.`);
      notifyChange();
      elements.outputRows
        .querySelector(`[data-output-index="${Math.min(index, outputs.length - 1)}"][data-output-field="outputId"]`)
        ?.focus();
      return;
    }

    const direction = action === "up" ? -1 : action === "down" ? 1 : 0;
    const target = index + direction;
    const moved = moveOutput(outputs, index, direction);
    if (direction === 0 || target < 0 || target >= outputs.length) return;
    outputs = moved;
    renderOutputs();
    setStatus(`Output moved ${action}.`);
    notifyChange();
    focusAction(target, action);
  }, listenerOptions);

  elements.addOutput.addEventListener("click", addOutput, listenerOptions);
  elements.clear.addEventListener("click", clear, listenerOptions);

  return Object.freeze({
    addOutput,
    clear,
    destroy() {
      listeners.abort();
    },
    draft,
    reportValidity,
    request,
  });
}
