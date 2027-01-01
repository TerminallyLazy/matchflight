import { DemoContractError, validateDemoSequence } from "./contract.js";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");

const state = {
  sequence: null,
  index: 0,
  timer: null,
  inView: true,
  paused: motionPreference.matches,
  reducedMotion: motionPreference.matches,
};

function requireElement(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Required interface element is missing: ${id}`);
  return element;
}

const recorder = requireElement("flight-recorder");
const failure = requireElement("evidence-failure");
const failureCategory = requireElement("failure-category");
const phaseRail = requireElement("phase-rail");
const graphLayer = requireElement("graph-layer");
const graphDescription = requireElement("graph-description");
const dependencyList = requireElement("dependency-list");
const evidenceRail = requireElement("evidence-rail");
const reasonCodes = requireElement("reason-codes");
const announcement = requireElement("state-announcement");
const rawFrame = requireElement("raw-frame");
const checksum = requireElement("sequence-checksum");
const progress = requireElement("scene-progress");
const resolutionPathFrom = requireElement("resolution-path-from");
const resolutionPathTo = requireElement("resolution-path-to");
const resolutionCurrent = requireElement("resolution-current");
const runtimeMode = requireElement("runtime-mode");
const runtimeStatus = runtimeMode.closest(".runtime");
if (runtimeStatus === null) throw new Error("Runtime status element is missing");
const supportingSections = [
  ...document.querySelectorAll(
    ".site-nav, .hero-actions, .receipt-inspector, .authority-strip, .service-handoff, .second-invariant",
  ),
];

const controls = {
  pause: document.getElementById("pause-control"),
  previous: document.getElementById("previous-control"),
  next: document.getElementById("next-control"),
  replay: document.getElementById("replay-control"),
};

function setText(id, value) {
  requireElement(id).textContent = String(value);
}

function createSvgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NAMESPACE, name);
  for (const [attribute, value] of Object.entries(attributes)) {
    element.setAttribute(attribute, String(value));
  }
  return element;
}

function shortIdentifier(identifier) {
  return identifier.length > 30
    ? `${identifier.slice(0, 10)}…${identifier.slice(-6)}`
    : identifier;
}

function stopTimer() {
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
}

function scheduleNextScene() {
  stopTimer();
  if (
    state.paused ||
    !state.inView ||
    state.sequence === null ||
    state.index >= state.sequence.frameOrder.length - 1
  ) {
    return;
  }
  state.timer = setTimeout(() => {
    showScene(state.index + 1);
  }, state.sequence.intervalMs);
}

function setPauseState() {
  controls.pause.setAttribute("aria-pressed", String(state.paused));
  controls.pause.dataset.playback = state.paused ? "paused" : "playing";
  controls.pause.title = state.paused ? "Resume automatic playback" : "Pause automatic playback";
  recorder.dataset.playback = state.paused ? "paused" : "playing";
}

function outputDepths(lineage, outputIds) {
  const depths = new Map(outputIds.map((identifier) => [identifier, 1]));
  for (let pass = 0; pass < outputIds.length; pass += 1) {
    for (const edge of lineage.parentEdges) {
      const parentDepth = depths.get(edge.parentOutputId) ?? 1;
      depths.set(edge.outputId, Math.max(depths.get(edge.outputId) ?? 1, parentDepth + 1));
    }
  }
  return depths;
}

function graphData(lineage) {
  const sourceIds = [...new Set([
    lineage.initialSourceIdentity,
    lineage.correctionSourceIdentity,
    ...lineage.sourceEdges.map((edge) => edge.sourceIdentity),
  ].filter(Boolean))];
  const outputIds = [...new Set([
    ...lineage.sourceEdges.map((edge) => edge.outputId),
    ...lineage.parentEdges.flatMap((edge) => [edge.parentOutputId, edge.outputId]),
    ...lineage.externalOutputIds,
    ...lineage.retractedExternalOutputIds,
  ])];
  return { sourceIds, outputIds, depths: outputDepths(lineage, outputIds) };
}

function distribute(items, top = 42, bottom = 378) {
  if (items.length <= 1) return new Map(items.map((item) => [item, 210]));
  return new Map(
    items.map((item, index) => [
      item,
      top + ((bottom - top) * index) / (items.length - 1),
    ]),
  );
}

function renderGraph(frame) {
  const { lineage } = frame;
  const { sourceIds, outputIds, depths } = graphData(lineage);
  const retractionWave = frame.sceneId === "MATCHFLIGHT_RETRACTED";
  const retractionOrder = new Map(
    lineage.retractedExternalOutputIds
      .map((identifier) => ({
        identifier,
        depth: depths.get(identifier) ?? 1,
      }))
      .sort(
        (left, right) =>
          left.depth - right.depth || left.identifier.localeCompare(right.identifier),
      )
      .map(({ identifier, depth }, order) => [
        identifier,
        { kind: depth > 1 ? "transitive" : "direct", order },
      ]),
  );
  const sourceY = distribute(sourceIds, 126, 294);
  const groupedOutputs = new Map();
  for (const identifier of outputIds) {
    const depth = depths.get(identifier) ?? 1;
    const group = groupedOutputs.get(depth) ?? [];
    group.push(identifier);
    groupedOutputs.set(depth, group);
  }

  const positions = new Map();
  for (const identifier of sourceIds) {
    positions.set(identifier, { x: 34, y: sourceY.get(identifier) - 29, width: 214, height: 58 });
  }
  for (const [depth, identifiers] of groupedOutputs) {
    const outputY = distribute(identifiers, 42, 378);
    const x = Math.min(678, 318 + (depth - 1) * 360);
    for (const identifier of identifiers) {
      positions.set(identifier, { x, y: outputY.get(identifier) - 27, width: 248, height: 54 });
    }
  }

  graphLayer.replaceChildren();
  const edgeGroup = createSvgElement("g", { class: "graph-edges" });
  const nodeGroup = createSvgElement("g", { class: "graph-nodes" });

  const appendEdge = (fromId, toId, kind) => {
    const from = positions.get(fromId);
    const to = positions.get(toId);
    if (!from || !to) return;
    const startX = from.x + from.width;
    const startY = from.y + from.height / 2;
    const endX = to.x;
    const endY = to.y + to.height / 2;
    const bend = Math.max(42, (endX - startX) / 2);
    const retracted = lineage.retractedExternalOutputIds.includes(toId);
    const corrected = fromId === lineage.correctionSourceIdentity;
    const wave = retractionWave ? retractionOrder.get(toId) : undefined;
    const classes = [
      "graph-edge",
      `graph-edge--${corrected || retracted ? "invalidated" : kind}`,
    ];
    if (wave) {
      classes.push(
        "graph-wave-target",
        `graph-wave-target--${wave.kind}`,
        `graph-wave-order-${wave.order}`,
      );
    }
    const path = createSvgElement("path", {
      class: classes.join(" "),
      d: `M ${startX} ${startY} C ${startX + bend} ${startY}, ${endX - bend} ${endY}, ${endX} ${endY}`,
      ...(wave
        ? {
            "data-retraction-kind": wave.kind,
            "data-retraction-order": wave.order,
          }
        : {}),
    });
    const title = createSvgElement("title");
    title.textContent = `${fromId} to ${toId}`;
    path.append(title);
    edgeGroup.append(path);
  };

  for (const edge of lineage.sourceEdges) {
    appendEdge(edge.sourceIdentity, edge.outputId, "source");
  }
  for (const edge of lineage.parentEdges) {
    appendEdge(edge.parentOutputId, edge.outputId, "parent");
  }

  const appendNode = (identifier, kind) => {
    const position = positions.get(identifier);
    if (!position) return;
    const isCorrection =
      kind === "source" && identifier === lineage.correctionSourceIdentity;
    const isRetracted = lineage.retractedExternalOutputIds.includes(identifier);
    const isExternal = lineage.externalOutputIds.includes(identifier);
    const wave = retractionWave ? retractionOrder.get(identifier) : undefined;
    const stateName = isCorrection
      ? "correction"
      : isRetracted
        ? "retracted"
        : kind === "source" && lineage.correctionSourceIdentity === null
          ? "current"
          : "evidence";
    const typeLabel = isCorrection
      ? "CORRECTION SOURCE"
      : isRetracted
        ? "RETRACTED OUTPUT"
        : kind === "source"
          ? "SOURCE REVISION"
          : isExternal
            ? "EXTERNAL DEPENDENT"
            : "MATCHFLIGHT ARTIFACT";
    const classes = ["graph-node", `graph-node--${stateName}`];
    if (wave) {
      classes.push(
        "graph-wave-target",
        `graph-wave-target--${wave.kind}`,
        `graph-wave-order-${wave.order}`,
      );
    }
    const group = createSvgElement("g", {
      class: classes.join(" "),
      "data-node-id": identifier,
      "data-evidence-status": isRetracted ? "retracted" : "recorded",
      ...(wave
        ? {
            "data-retraction-kind": wave.kind,
            "data-retraction-order": wave.order,
          }
        : {}),
    });
    const rect = createSvgElement("rect", {
      x: position.x,
      y: position.y,
      width: position.width,
      height: position.height,
      rx: 2,
    });
    const label = createSvgElement("text", {
      class: "graph-node__label",
      x: position.x + 14,
      y: position.y + 23,
    });
    label.textContent = shortIdentifier(identifier);
    const type = createSvgElement("text", {
      class: "graph-node__type",
      x: position.x + 14,
      y: position.y + 42,
    });
    type.textContent = typeLabel;
    group.append(rect, label, type);
    nodeGroup.append(group);
  };

  sourceIds.forEach((identifier) => appendNode(identifier, "source"));
  outputIds.forEach((identifier) => appendNode(identifier, "output"));
  graphLayer.append(edgeGroup, nodeGroup);
  graphDescription.textContent = `${frame.story.caption} ${lineage.sourceEdges.length} source edges and ${lineage.parentEdges.length} parent edges are shown.`;
}

function makeDependencyItem(label, from, to, invalidated) {
  const item = document.createElement("li");
  item.className = invalidated ? "is-invalidated" : "is-evidence";
  const type = document.createElement("strong");
  type.textContent = label;
  const path = document.createElement("span");
  path.textContent = `${from} → ${to}`;
  item.append(type, path);
  return item;
}

function renderDependencyList(frame) {
  const { lineage } = frame;
  dependencyList.replaceChildren();
  for (const edge of lineage.sourceEdges) {
    const invalidated =
      edge.sourceIdentity === lineage.correctionSourceIdentity ||
      lineage.retractedExternalOutputIds.includes(edge.outputId);
    dependencyList.append(
      makeDependencyItem(
        invalidated ? "Invalidation edge" : "Source evidence edge",
        edge.sourceIdentity,
        edge.outputId,
        invalidated,
      ),
    );
  }
  for (const edge of lineage.parentEdges) {
    const invalidated = lineage.retractedExternalOutputIds.includes(edge.outputId);
    dependencyList.append(
      makeDependencyItem(
        invalidated ? "Retracted parent edge" : "Parent output edge",
        edge.parentOutputId,
        edge.outputId,
        invalidated,
      ),
    );
  }
}

function makeEvidenceCard(identifier, type, evidenceState) {
  const card = document.createElement("article");
  card.className = `evidence-item evidence-item--${evidenceState}`;
  card.dataset.evidenceId = identifier;
  card.dataset.evidenceState = evidenceState;
  const label = document.createElement("span");
  label.textContent = type;
  const value = document.createElement("strong");
  value.textContent = identifier;
  card.append(label, value);
  return card;
}

function renderEvidenceRail(frame) {
  const { lineage } = frame;
  evidenceRail.replaceChildren();
  evidenceRail.append(
    makeEvidenceCard(
      lineage.initialSourceIdentity,
      "Observed source revision",
      lineage.correctionSourceIdentity === null ? "current" : "evidence",
    ),
  );
  if (lineage.correctionSourceIdentity !== null) {
    evidenceRail.append(
      makeEvidenceCard(
        lineage.correctionSourceIdentity,
        "Correction source revision",
        "correction",
      ),
    );
  }
  for (const outputId of lineage.externalOutputIds) {
    const retracted = lineage.retractedExternalOutputIds.includes(outputId);
    evidenceRail.append(
      makeEvidenceCard(
        outputId,
        retracted ? "Retracted external output" : "External dependent output",
        retracted ? "retracted" : "dependent",
      ),
    );
  }
}

function renderReasonCodes(frame) {
  reasonCodes.replaceChildren();
  if (frame.lineage.correctionReasonCodes.length === 0) {
    const item = document.createElement("li");
    item.className = "is-clear";
    item.textContent = "No correction reason code in this scene";
    reasonCodes.append(item);
    return;
  }
  for (const code of frame.lineage.correctionReasonCodes) {
    const item = document.createElement("li");
    item.className = "is-correction";
    item.textContent = `Correction reason · ${code}`;
    reasonCodes.append(item);
  }
}

function renderPhaseRail(frame) {
  const phaseItems = [...phaseRail.querySelectorAll("[data-scene-id]")];
  const activeIndex = phaseItems.findIndex(
    (item) => item.dataset.sceneId === frame.sceneId,
  );
  phaseItems.forEach((item, index) => {
    const active = item.dataset.sceneId === frame.sceneId;
    item.classList.toggle("is-active", active);
    item.classList.toggle("is-complete", index < activeIndex);
    item.classList.toggle(
      "is-invalidation",
      active && ["SOURCE_CORRECTED", "MATCHFLIGHT_RETRACTED"].includes(frame.sceneId),
    );
    item.dataset.status = active ? "ACTIVE" : index < activeIndex ? "RECORDED" : "PENDING";
    if (active) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
}

function currentFrame() {
  if (state.sequence === null) return null;
  const sceneId = state.sequence.frameOrder[state.index];
  return state.sequence.frames.find((frame) => frame.sceneId === sceneId) ?? null;
}

function renderScene() {
  const frame = currentFrame();
  if (frame === null || state.sequence === null) return;

  recorder.dataset.sceneId = frame.sceneId;
  recorder.dataset.presentationState =
    frame.sceneId === "SOURCE_CORRECTED"
      ? "correction-focus"
      : frame.sceneId === "MATCHFLIGHT_RETRACTED"
        ? "retraction-wave"
        : "evidence-recorded";
  renderPhaseRail(frame);
  setText("story-label", frame.story.label);
  setText("story-title", frame.story.title);
  setText("story-caption", frame.story.caption);
  renderGraph(frame);
  renderDependencyList(frame);
  renderEvidenceRail(frame);
  renderReasonCodes(frame);
  rawFrame.textContent = JSON.stringify(frame, null, 2);
  checksum.textContent = `Unkeyed reproducibility checksum · SHA-256 ${state.sequence.integrity.checksum}`;
  const provisionalFrame = state.sequence.frames.find(
    (candidate) => candidate.sceneId === "AGENT_INFERRED",
  );
  const retractedFrame = state.sequence.frames.find(
    (candidate) => candidate.sceneId === "MATCHFLIGHT_RETRACTED",
  );
  resolutionPathFrom.textContent = provisionalFrame.resolution.resolution.status;
  resolutionPathTo.textContent = retractedFrame.resolution.resolution.status;
  resolutionCurrent.textContent = frame.resolution.resolution.status;
  resolutionCurrent.dataset.resolutionStatus = frame.resolution.resolution.status;
  progress.value = frame.story.step;
  progress.textContent = `Scene ${frame.story.step} of ${state.sequence.frames.length}`;
  progress.setAttribute(
    "aria-label",
    `Scene ${frame.story.step} of ${state.sequence.frames.length}`,
  );
  announcement.textContent = frame.story.announcement;
}

function showScene(nextIndex) {
  if (state.sequence === null) return;
  const boundedIndex = Math.max(
    0,
    Math.min(nextIndex, state.sequence.frameOrder.length - 1),
  );
  if (boundedIndex === state.index) {
    scheduleNextScene();
    return;
  }
  state.index = boundedIndex;
  renderScene();
  scheduleNextScene();
}

function togglePause() {
  state.paused = !state.paused;
  setPauseState();
  if (state.paused) stopTimer();
  else scheduleNextScene();
}

function replay() {
  const changedScene = state.index !== 0;
  state.index = 0;
  state.paused = false;
  setPauseState();
  if (changedScene) renderScene();
  scheduleNextScene();
}

function validationCategory(error) {
  if (error instanceof DemoContractError) return error.code;
  if (error instanceof Error && error.message.startsWith("HEALTH_BOUNDARY_INVALID")) {
    return "HEALTH_BOUNDARY_INVALID";
  }
  return "PUBLIC_CONTRACT_UNAVAILABLE";
}

function failClosed(error) {
  stopTimer();
  state.sequence = null;
  recorder.dataset.contractState = "error";
  recorder.hidden = true;
  for (const item of phaseRail.querySelectorAll(".is-active")) {
    item.classList.remove("is-active", "is-invalidation");
    item.removeAttribute("aria-current");
  }
  failureCategory.textContent = validationCategory(error);
  failure.hidden = false;
  supportingSections.forEach((section) => {
    section.hidden = true;
  });
  failure.prepend(runtimeStatus);
  runtimeStatus.dataset.status = "failure";
  runtimeMode.textContent = "Evidence unavailable · fail closed";
}

function validateHealth(health) {
  if (
    health?.status !== "ok" ||
    health.mode !== "static-replay" ||
    health.scope !== "data_use_only" ||
    health.financialAuthority !== false
  ) {
    throw new Error("HEALTH_BOUNDARY_INVALID: static replay data-use boundary required");
  }
}

async function start() {
  document.documentElement.dataset.motion = state.reducedMotion ? "reduced" : "full";
  runtimeStatus.dataset.status = "loading";
  setPauseState();
  try {
    const [healthResponse, sequenceResponse] = await Promise.all([
      fetch("./health", { headers: { Accept: "application/json" } }),
      fetch("./demo-sequence.json", { headers: { Accept: "application/json" } }),
    ]);
    if (!healthResponse.ok) {
      throw new Error(`./health returned HTTP ${healthResponse.status}`);
    }
    if (!sequenceResponse.ok) {
      throw new Error(`./demo-sequence.json returned HTTP ${sequenceResponse.status}`);
    }
    const [health, candidateSequence] = await Promise.all([
      healthResponse.json(),
      sequenceResponse.json(),
    ]);
    validateHealth(health);
    const verifiedSequence = await validateDemoSequence(candidateSequence);
    state.sequence = verifiedSequence;
    state.index = 0;
    recorder.dataset.contractState = "verified";
    recorder.hidden = false;
    failure.hidden = true;
    supportingSections.forEach((section) => {
      section.hidden = false;
    });
    runtimeStatus.dataset.status = "verified";
    runtimeMode.textContent = "Verified synthetic replay · data use only";
    renderScene();
    scheduleNextScene();
  } catch (error) {
    failClosed(error);
  }
}

// Keep the still underneath the video so a slow start or decoding error cannot blank the hero.
function setupMotion() {
  const video = requireElement("hero-motion");
  const toggle = requireElement("motion-toggle");
  let heroInView = true;
  let paused = false;

  function setPaused(value) {
    paused = value;
    toggle.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    toggle.hidden = false;
  }

  function syncPlayback() {
    if (state.reducedMotion || paused || document.hidden || !heroInView || video.error) {
      video.pause();
      return;
    }
    video.play().catch((error) => {
      // A browser can block even muted playback until the user interacts.
      if (error.name === "NotAllowedError") setPaused(true);
    });
  }

  video.addEventListener("playing", () => {
    video.classList.add("ready");
    toggle.hidden = false;
  });
  video.addEventListener("error", () => {
    video.classList.remove("ready");
    toggle.hidden = true;
  });
  toggle.addEventListener("click", () => {
    setPaused(!paused);
    syncPlayback();
  });
  motionPreference.addEventListener("change", () => {
    state.reducedMotion = motionPreference.matches;
    document.documentElement.dataset.motion = state.reducedMotion ? "reduced" : "full";
    if (state.reducedMotion && !state.paused) togglePause();
    syncPlayback();
  });
  document.addEventListener("visibilitychange", syncPlayback);
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === video) {
          heroInView = entry.isIntersecting;
          syncPlayback();
        } else {
          // Do not advance the evidence timeline while someone is reading below it.
          state.inView = entry.isIntersecting;
          scheduleNextScene();
        }
      }
    });
    observer.observe(video);
    observer.observe(recorder);
  } else {
    syncPlayback();
  }
}

let copyTimer;
requireElement("copy-command").addEventListener("click", async () => {
  const command = requireElement("replay-command");
  try {
    await navigator.clipboard.writeText(command.textContent);
    setText("copy-label", "Copied");
  } catch {
    window.getSelection()?.selectAllChildren(command);
    setText("copy-label", "Selected");
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => setText("copy-label", "Copy"), 2200);
});

requireElement("watch-replay").addEventListener("click", replay);
phaseRail.querySelectorAll("button").forEach((button, index) => {
  button.addEventListener("click", () => {
    if (!state.paused) togglePause();
    showScene(index);
  });
});

controls.pause.addEventListener("click", togglePause);
controls.previous.addEventListener("click", () => showScene(state.index - 1));
controls.next.addEventListener("click", () => showScene(state.index + 1));
controls.replay.addEventListener("click", replay);

recorder.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") {
    event.preventDefault();
    showScene(state.index + 1);
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    showScene(state.index - 1);
  }
});

start();
setupMotion();
