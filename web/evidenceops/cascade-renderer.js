const MAX_OUTPUT_COUNT = 12;
const MAX_IDENTIFIER_LENGTH = 128;
const MAX_SOURCE_LENGTH = 10_000;
const MAX_CONTEXT_LENGTH = 1_000;
const LAYER_DELAY_MS = 90;
const NODE_TRANSITION_MS = 220;
const IDENTIFIER_PATTERN = /^[a-zA-Z0-9._:-]+$/;
const OUTPUT_STATUSES = new Set(["active", "retracted", "unaffected"]);
const activeRenders = new WeakMap();

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isBoundedIdentifier(value) {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= MAX_IDENTIFIER_LENGTH &&
    IDENTIFIER_PATTERN.test(value)
  );
}

function validateOutputs(result) {
  if (!isRecord(result) || !Array.isArray(result.outputs)) {
    throw new TypeError("Validated result outputs must be an array");
  }
  if (result.outputs.length < 1) {
    throw new Error("Validated result must contain at least 1 output");
  }
  if (result.outputs.length > MAX_OUTPUT_COUNT) {
    throw new Error("Validated result must contain at most 12 outputs");
  }

  const outputById = new Map();
  for (const output of result.outputs) {
    if (!isRecord(output) || !isBoundedIdentifier(output.outputId)) {
      throw new Error("Validated result output IDs must be bounded identifiers");
    }
    if (outputById.has(output.outputId)) {
      throw new Error("Validated result output IDs must be unique");
    }
    if (
      typeof output.dependsOnSource !== "boolean" ||
      !OUTPUT_STATUSES.has(output.status)
    ) {
      throw new Error("Validated result contains an invalid output state");
    }
    if (
      !Array.isArray(output.parentOutputIds) ||
      output.parentOutputIds.length > MAX_OUTPUT_COUNT ||
      !output.parentOutputIds.every(isBoundedIdentifier)
    ) {
      throw new Error("Validated result contains invalid parent output IDs");
    }
    if (new Set(output.parentOutputIds).size !== output.parentOutputIds.length) {
      throw new Error("Validated result contains repeated parent output IDs");
    }
    outputById.set(output.outputId, output);
  }

  for (const output of result.outputs) {
    if (output.parentOutputIds.some((parentId) => !outputById.has(parentId))) {
      throw new Error("Validated result contains an unknown parent output ID");
    }
  }

  return { outputs: result.outputs, outputById };
}

function containsRetractedCycle(outputs, outputById) {
  const visiting = new Set();
  const visited = new Set();

  function visit(outputId) {
    if (visiting.has(outputId)) return true;
    if (visited.has(outputId)) return false;

    visiting.add(outputId);
    const output = outputById.get(outputId);
    for (const parentId of output.parentOutputIds) {
      if (outputById.get(parentId).status !== "retracted") continue;
      if (visit(parentId)) return true;
    }
    visiting.delete(outputId);
    visited.add(outputId);
    return false;
  }

  return outputs
    .filter(({ status }) => status === "retracted")
    .some(({ outputId }) => visit(outputId));
}

export function buildCascadeLayers(result) {
  const { outputs, outputById } = validateOutputs(result);
  const retracted = outputs.filter(({ status }) => status === "retracted");
  if (retracted.length === 0) return [];
  if (containsRetractedCycle(outputs, outputById)) {
    throw new Error("Validated result contains an unresolved dependency graph");
  }

  const layers = [];
  const placed = new Set();
  const sourceReachable = new Set();
  let remaining = [...retracted];
  while (remaining.length > 0) {
    const nextLayer = remaining.filter((output) => {
      const relevantParents = output.parentOutputIds.filter(
        (parentId) => outputById.get(parentId).status === "retracted",
      );
      return (
        relevantParents.every((parentId) => placed.has(parentId)) &&
        (
          output.dependsOnSource ||
          relevantParents.some((parentId) => sourceReachable.has(parentId))
        )
      );
    });

    if (nextLayer.length === 0) {
      throw new Error("Validated result contains an unresolved dependency graph");
    }

    layers.push(nextLayer.map(({ outputId }) => outputId));
    nextLayer.forEach(({ outputId }) => {
      placed.add(outputId);
      sourceReachable.add(outputId);
    });
    remaining = remaining.filter(({ outputId }) => !placed.has(outputId));
  }

  return layers;
}

export function createBoundedSourceDiff(original, corrected, contextLength = 80) {
  if (typeof original !== "string" || typeof corrected !== "string") {
    throw new TypeError("Source diff values must be strings");
  }
  if (
    !Number.isSafeInteger(contextLength) ||
    contextLength < 0 ||
    contextLength > MAX_CONTEXT_LENGTH
  ) {
    throw new RangeError(
      "Source diff context length must be a safe integer between 0 and 1000",
    );
  }

  const originalPoints = Array.from(original);
  const correctedPoints = Array.from(corrected);
  const shorterLength = Math.min(originalPoints.length, correctedPoints.length);
  let prefixLength = 0;
  while (
    prefixLength < shorterLength &&
    originalPoints[prefixLength] === correctedPoints[prefixLength]
  ) {
    prefixLength += 1;
  }

  const maximumSuffixLength = shorterLength - prefixLength;
  let suffixLength = 0;
  while (
    suffixLength < maximumSuffixLength &&
    originalPoints[originalPoints.length - suffixLength - 1] ===
      correctedPoints[correctedPoints.length - suffixLength - 1]
  ) {
    suffixLength += 1;
  }

  function side(value, points) {
    const changeEnd = points.length - suffixLength;
    return {
      before: points.slice(
        Math.max(0, prefixLength - contextLength),
        prefixLength,
      ).join(""),
      changed: points.slice(prefixLength, changeEnd).join(""),
      after: points.slice(changeEnd, changeEnd + contextLength).join(""),
      full: value,
    };
  }

  return {
    original: side(original, originalPoints),
    corrected: side(corrected, correctedPoints),
  };
}

function requiredContainer(root, id) {
  const container = root.querySelector(`#${id}`);
  if (
    !container ||
    typeof container.replaceChildren !== "function" ||
    !container.classList
  ) {
    throw new Error(`Missing required cascade container: ${id}`);
  }
  return container;
}

function textElement(document, tagName, className, value) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = value;
  return element;
}

function renderDiffSide(document, diff, variant) {
  const article = document.createElement("article");
  article.className = `source-diff__revision source-diff__revision--${variant}`;

  const heading = document.createElement("header");
  heading.className = "source-diff__heading";
  const label = variant === "original" ? "Original source" : "Corrected source";
  const boundary = variant === "original" ? "Superseded" : "Validated current";
  heading.append(
    textElement(document, "span", "source-diff__label", label),
    textElement(document, "span", "source-diff__boundary", boundary),
  );

  const excerpt = document.createElement("p");
  excerpt.className = "source-diff__excerpt";
  excerpt.append(
    textElement(document, "span", "source-diff__stable", diff.before),
    textElement(
      document,
      "mark",
      `source-diff__changed source-diff__changed--${variant}`,
      diff.changed,
    ),
    textElement(document, "span", "source-diff__stable", diff.after),
  );

  const full = document.createElement("details");
  full.className = "source-diff__full";
  full.append(
    textElement(document, "summary", "", `Show full ${variant} source`),
    textElement(document, "pre", "", diff.full),
  );

  article.append(heading, excerpt, full);
  return article;
}

function renderOutputNode(document, output, layerIndex = null) {
  const node = document.createElement("article");
  node.className = "cascade-output";

  if (output.status === "retracted") {
    node.classList.add("cascade-output--retracted");
    node.dataset.status = "retracted";
  } else {
    node.classList.add("cascade-output--unaffected");
    node.dataset.status = output.status === "active" ? "active" : "unaffected";
  }

  if (layerIndex !== null) {
    node.classList.add("cascade-output--animated");
    node.dataset.layer = String(layerIndex);
    node.style.setProperty(
      "--cascade-delay",
      `${layerIndex * LAYER_DELAY_MS}ms`,
    );
  }

  const heading = document.createElement("div");
  heading.className = "cascade-output__heading";
  heading.append(
    textElement(document, "strong", "cascade-output__id", output.outputId),
    textElement(document, "span", "cascade-output__kind", output.kind),
  );

  const status = textElement(
    document,
    "span",
    "cascade-output__status",
    output.status,
  );
  node.append(
    heading,
    textElement(document, "p", "cascade-output__summary", output.summary),
    status,
  );
  return node;
}

function renderTextItem(document, output, layerIndex, sourceKey, outputById) {
  const item = document.createElement("li");
  const position = layerIndex === null
    ? "Outside correction cascade"
    : layerIndex === 0
      ? "Direct source dependency"
      : `Cascade layer ${layerIndex + 1}`;
  const relevantParents = output.parentOutputIds.filter(
    (parentId) => outputById.get(parentId).status === "retracted",
  );
  const dependencies = [
    ...(output.dependsOnSource ? [`source ${sourceKey}`] : []),
    ...relevantParents.map((parentId) => `output ${parentId}`),
  ];
  const dependencyText = layerIndex === null
    ? "Not part of the retracted dependency graph"
    : `Depends on ${dependencies.join(", ")}`;
  item.append(
    textElement(document, "span", "cascade-text__position", position),
    textElement(document, "strong", "cascade-text__id", output.outputId),
    textElement(document, "span", "cascade-text__summary", output.summary),
    textElement(document, "span", "cascade-text__status", output.status),
    textElement(document, "span", "cascade-text__parents", dependencyText),
  );
  return item;
}

function validateRenderInput(root, request, result, reducedMotion, onComplete) {
  if (
    !root ||
    typeof root.querySelector !== "function" ||
    !root.classList ||
    !root.ownerDocument ||
    typeof root.ownerDocument.createElement !== "function"
  ) {
    throw new TypeError("Cascade root must be a DOM element");
  }
  if (
    !isRecord(request) ||
    request.formatVersion !== "evidenceops-request/v1" ||
    !isBoundedIdentifier(request.sourceKey) ||
    typeof request.originalSource !== "string" ||
    typeof request.correctedSource !== "string" ||
    request.originalSource.trim().length < 1 ||
    request.originalSource.length > MAX_SOURCE_LENGTH ||
    request.correctedSource.trim().length < 1 ||
    request.correctedSource.length > MAX_SOURCE_LENGTH ||
    request.originalSource === request.correctedSource
  ) {
    throw new Error("Validated request source data was invalid");
  }
  if (
    !isRecord(result) ||
    result.formatVersion !== "evidenceops-result/v1" ||
    !isBoundedIdentifier(result.sourceKey) ||
    result.sourceKey !== request.sourceKey
  ) {
    throw new Error("Validated EvidenceOps result was invalid");
  }
  if (typeof reducedMotion !== "boolean") {
    throw new TypeError("Reduced-motion preference must be a boolean");
  }
  if (typeof onComplete !== "function") {
    throw new TypeError("Cascade completion callback must be a function");
  }
}

function validateRenderableOutputText(outputs) {
  for (const output of outputs) {
    if (
      typeof output.kind !== "string" ||
      output.kind.length < 1 ||
      output.kind.length > 80 ||
      typeof output.summary !== "string" ||
      output.summary.length < 1 ||
      output.summary.length > 500
    ) {
      throw new Error("Validated result output text was invalid");
    }
  }
}

export function renderCascade(options) {
  if (!isRecord(options)) {
    throw new TypeError("Cascade render options must be an object");
  }
  const {
    root,
    request,
    result,
    reducedMotion = false,
    onComplete = () => {},
  } = options;
  validateRenderInput(root, request, result, reducedMotion, onComplete);

  const layers = buildCascadeLayers(result);
  const { outputs, outputById } = validateOutputs(result);
  validateRenderableOutputText(outputs);
  const diff = createBoundedSourceDiff(
    request.originalSource,
    request.correctedSource,
  );
  const sourceDiff = requiredContainer(root, "source-diff");
  const graph = requiredContainer(root, "cascade-graph");
  const textList = requiredContainer(root, "cascade-text");

  activeRenders.get(root)?.cleanup();
  root.classList.remove("cascade-panel--complete");
  sourceDiff.replaceChildren();
  graph.replaceChildren();
  textList.replaceChildren();

  const document = root.ownerDocument;
  sourceDiff.append(
    renderDiffSide(document, diff.original, "original"),
    renderDiffSide(document, diff.corrected, "corrected"),
  );

  const flow = document.createElement("div");
  flow.className = "cascade-flow";
  const source = document.createElement("article");
  source.className = "cascade-source";
  source.append(
    textElement(document, "span", "cascade-source__boundary", "Validated source"),
    textElement(document, "strong", "cascade-source__key", request.sourceKey),
    textElement(document, "span", "cascade-source__status", "stable / current"),
  );
  flow.append(source);

  const layerById = new Map();
  layers.forEach((outputIds, layerIndex) => {
    const layer = document.createElement("section");
    layer.className = "cascade-layer";
    layer.dataset.layer = String(layerIndex);
    layer.append(
      textElement(
        document,
        "h3",
        "cascade-layer__label",
        layerIndex === 0
          ? "Direct source retractions"
          : `Validated cascade layer ${layerIndex + 1}`,
      ),
    );

    const branches = document.createElement("div");
    branches.className = "cascade-layer__branches";
    for (const outputId of outputIds) {
      const output = outputById.get(outputId);
      layerById.set(outputId, layerIndex);
      const branch = document.createElement("div");
      branch.className = "cascade-branch";
      const edges = document.createElement("div");
      edges.className = "cascade-branch__edges";
      const parentIds = [
        ...(output.dependsOnSource ? [request.sourceKey] : []),
        ...output.parentOutputIds.filter(
          (parentId) => outputById.get(parentId).status === "retracted",
        ),
      ];
      for (const parentId of parentIds) {
        const edge = textElement(
          document,
          "span",
          "cascade-edge",
          `${parentId} → ${output.outputId}`,
        );
        edge.setAttribute("aria-hidden", "true");
        edges.append(edge);
      }
      branch.append(edges, renderOutputNode(document, output, layerIndex));
      branches.append(branch);
    }
    layer.append(branches);
    flow.append(layer);
  });

  const outside = outputs.filter(({ status }) => status !== "retracted");
  if (outside.length > 0) {
    const unaffected = document.createElement("section");
    unaffected.className = "cascade-unaffected";
    unaffected.append(
      textElement(
        document,
        "h3",
        "cascade-unaffected__label",
        "Outside the validated correction cascade",
      ),
    );
    const unaffectedNodes = document.createElement("div");
    unaffectedNodes.className = "cascade-unaffected__nodes";
    outside.forEach((output) => {
      unaffectedNodes.append(renderOutputNode(document, output));
    });
    unaffected.append(unaffectedNodes);
    flow.append(unaffected);
  }
  graph.append(flow);

  for (const layer of layers) {
    for (const outputId of layer) {
      const output = outputById.get(outputId);
      textList.append(renderTextItem(
        document,
        output,
        layerById.get(outputId),
        request.sourceKey,
        outputById,
      ));
    }
  }
  outside.forEach((output) => {
    textList.append(renderTextItem(
      document,
      output,
      null,
      request.sourceKey,
      outputById,
    ));
  });

  let completed = false;
  let disposed = false;
  let timer = null;
  let handle;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const finish = () => {
    if (completed || disposed) return;
    completed = true;
    clearTimer();
    root.classList.add("cascade-panel--complete");
    onComplete();
  };
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    clearTimer();
    if (activeRenders.get(root) === handle) activeRenders.delete(root);
  };
  handle = Object.freeze({ finish, cleanup });
  activeRenders.set(root, handle);

  const lastLayerIndex = Math.max(0, layers.length - 1);
  const totalDuration = layers.length === 0
    ? 0
    : (lastLayerIndex * LAYER_DELAY_MS) + NODE_TRANSITION_MS;
  if (reducedMotion || totalDuration === 0) {
    finish();
  } else {
    timer = setTimeout(finish, totalDuration);
  }

  return handle;
}
