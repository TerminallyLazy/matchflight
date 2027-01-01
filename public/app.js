import { DemoContractError, validateDemoSequence } from "./contract.js";

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";

const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");

const state = {
  sequence: null,
  index: 0,
  trace: null,
  elapsed: 0,
  ended: false,
  inView: !("IntersectionObserver" in window),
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
const receipt = requireElement("receipt-details");
const checksum = requireElement("sequence-checksum");
const progress = requireElement("scene-progress");
const resolutionPathFrom = requireElement("resolution-path-from");
const resolutionPathTo = requireElement("resolution-path-to");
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

function createSvgElement(name, attributes = {}) {
  const element = document.createElementNS(SVG_NAMESPACE, name);
  for (const [attribute, value] of Object.entries(attributes)) {
    element.setAttribute(attribute, String(value));
  }
  return element;
}

// One clock drives the playhead, optics and frame changes. Never accrue time
// while paused, in a background tab, or before the stage comes into view.
let animationFrame = null;
let lastTick = null;
function syncClock() {
  const running = state.sequence && !state.paused && state.inView && !document.hidden;
  if (!running) {
    if (animationFrame !== null) cancelAnimationFrame(animationFrame);
    animationFrame = null;
    lastTick = null;
  } else if (animationFrame === null) {
    animationFrame = requestAnimationFrame(tick);
  }
}

function tick(now) {
  animationFrame = null;
  state.elapsed += now - (lastTick ?? now);
  lastTick = now;
  if (state.elapsed >= state.sequence.intervalMs) {
    if (state.index === state.sequence.frameOrder.length - 1) {
      state.elapsed = state.sequence.intervalMs;
      state.ended = true;
      setPaused(true);
    } else {
      showScene(state.index + 1);
    }
  } else {
    if (!state.reducedMotion) paintScene();
    syncClock();
  }
}

function setPaused(paused) {
  state.paused = paused;
  controls.pause.setAttribute("aria-pressed", String(paused));
  controls.pause.title = paused ? "Play" : "Pause";
  controls.pause.setAttribute("aria-label", controls.pause.title);
  recorder.dataset.playback = paused ? "paused" : "playing";
  paintScene();
  syncClock();
}

function outputDepths(lineage, outputIds) {
  const depths = new Map(outputIds.map((identifier) => [identifier, 1]));
  for (let pass = 0; pass < outputIds.length; pass += 1) {
    for (const edge of lineage.parentEdges) {
      if (!depths.has(edge.outputId)) continue;
      const parentDepth = depths.get(edge.parentOutputId) ?? 1;
      depths.set(edge.outputId, Math.max(depths.get(edge.outputId) ?? 1, parentDepth + 1));
    }
  }
  return depths;
}

const field = requireElement("signal-field");
const atlas = requireElement("relay-atlas");
const title = requireElement("story-title");
const ctx = field.getContext("2d");
const tau = 2 * Math.PI;
const ember = "#ff6422";
const ice = "#50cfff";
const red = "#ff4936";
const clamp = (value) => Math.min(1, Math.max(0, value));
const mix = (from, to, fraction) => from + (to - from) * fraction;
function ease(value) {
  const t = clamp(value);
  return t * t * (3 - 2 * t);
}

// Only the observation and agent branches are on stage. Internal receipt edges
// remain in Dependencies; a correction supersedes the source, not its history.
function traceModel(frame) {
  const { lineage, sceneId } = frame;
  const observed = sceneId === "AGENT_OBSERVED";
  const wave = sceneId === "MATCHFLIGHT_RETRACTED";
  const source = lineage.initialSourceIdentity;
  const symbols = {
    "goal-observation": [1, "Goal"],
    notification: [2, "Goal alert"],
    analysis: [3, "Market note"],
    digest: [4, "Summary"],
  };
  const nodes = new Map();
  const edges = [];
  const sourceLabel = lineage.correctionSourceIdentity ? "Corrected feed" : "Match feed";
  nodes.set(source, {
    id: source, label: sourceLabel, symbol: 0, depth: 0, arrival: 0,
    correction: lineage.correctionSourceIdentity,
  });
  const outputs = frame.report.outputs.filter((output) => observed
    ? output.kind === "goal-observation"
    : lineage.externalOutputIds.includes(output.outputId));
  const depths = outputDepths(lineage, outputs.map((output) => output.outputId));
  outputs.sort((a, b) => depths.get(a.outputId) - depths.get(b.outputId));
  outputs.forEach(({ outputId: id, kind }, order) => {
    const depth = depths.get(id);
    const [symbol, label] = Object.hasOwn(symbols, kind) ? symbols[kind] : [4, kind];
    const retracted = lineage.retractedExternalOutputIds.includes(id);
    const arrival = observed ? 0.91 : depth > 1 ? 2.6 : 1.08 + order * 0.38;
    nodes.set(id, { id, symbol, label, depth, order, arrival, retracted, wave: wave && retracted });
  });
  function link(from, to) {
    if (!nodes.has(from) || !nodes.has(to)) return;
    edges.push({ from: nodes.get(from), to: nodes.get(to) });
  }
  lineage.sourceEdges.forEach((edge) => link(edge.sourceIdentity, edge.outputId));
  lineage.parentEdges.forEach((edge) => link(edge.parentOutputId, edge.outputId));
  return {
    nodes, edges, observed, wave, source: nodes.get(source),
    corrected: sceneId === "SOURCE_CORRECTED", inferred: sceneId === "AGENT_INFERRED",
  };
}

function sceneTitle(frame) {
  const minute = frame.resolution.market.observedMinute;
  const { externalOutputIds, retractedExternalOutputIds } = frame.lineage;
  switch (frame.sceneId) {
    case "AGENT_OBSERVED": return minute === null ? "The feed reports a goal." : `The feed reports a goal at ${minute}′.`;
    case "AGENT_INFERRED": return `${externalOutputIds.length} agents act on the report.`;
    case "SOURCE_CORRECTED": return "The feed corrects the report.";
    case "MATCHFLIGHT_RETRACTED": return `MatchFlight retracts all ${retractedExternalOutputIds.length} outputs.`;
  }
}

function renderGraph(frame) {
  const trace = traceModel(frame);
  state.trace = trace;
  graphLayer.replaceChildren();
  for (const edge of trace.edges) {
    edge.path = createSvgElement("path", { class: "graph-edge" });
    graphLayer.append(edge.path);
  }
  for (const node of trace.nodes.values()) {
    const group = createSvgElement("g", {
      class: "graph-node",
      "data-node-id": node.id,
      "data-evidence-status": node.retracted ? "retracted" : "recorded",
      ...(node.wave ? {
        "data-retraction-kind": node.depth > 1 ? "transitive" : "direct",
        "data-retraction-order": node.order,
        "data-arrival": node.arrival,
      } : {}),
    });
    const label = createSvgElement("text", { class: "graph-node__label" });
    label.textContent = node.label;
    const description = createSvgElement("title");
    description.textContent = node.correction
      ? `${node.id} → ${node.correction}`
      : `${node.id}${node.retracted ? " · Retracted" : ""}`;
    node.group = group;
    node.labelText = label;
    node.disc = createSvgElement("ellipse", {
      fill: "#111c29", stroke: node.retracted ? red : node.depth ? ice : ember,
    });
    group.append(description, node.disc, label);
    if (node.wave) {
      node.strike = createSvgElement("line", { class: "graph-node__strike" });
      group.append(node.strike);
    }
    graphLayer.append(group);
  }
  graphDescription.textContent = `${frame.story.announcement} ${frame.story.caption}`;
  sizeGraph();
}

function sizeGraph() {
  const trace = state.trace;
  if (!trace) return;
  const { width, height } = field.getBoundingClientRect();
  if (!width || !height) return;
  const ratio = Math.min(2, window.devicePixelRatio);
  if (field.width !== Math.round(width * ratio) || field.height !== Math.round(height * ratio)) {
    field.width = Math.round(width * ratio);
    field.height = Math.round(height * ratio);
  }
  if (ctx) {
    ctx.setTransform(field.width / width, 0, 0, field.height / height, 0, 0);
    ctx.imageSmoothingQuality = "medium";
  }
  trace.width = width;
  trace.height = height;
  trace.vertical = height > width * 0.8;
  const size = trace.vertical ? Math.min(width * 0.252, height * 0.204) : Math.min(width * 0.136, height * 0.34);
  for (const node of trace.nodes.values()) {
    const input = !node.depth;
    const branch = !trace.observed && node.depth === 1;
    const across = branch ? (node.order ? 0.73 : 0.27) : 0.5;
    const along = trace.observed ? (input ? 0.235 : 0.765) : [0.16, 0.5, 0.84][node.depth];
    node.x = width * (trace.vertical ? across : along);
    node.y = height * (trace.vertical ? along * 0.91 + 0.04 : across - 0.045);
    node.size = size * (trace.observed ? 1.46 : input ? 1.17 : 1);
    const labelY = trace.vertical && input ? -node.size * 0.45 - 9 : node.size * 0.425 + 24;
    node.rest = { x: node.x, y: node.y, size: node.size, labelY };
    node.group.setAttribute("transform", `translate(${node.x} ${node.y})`);
    node.labelText.setAttribute("y", labelY);
    node.disc.setAttribute("rx", node.size * 0.44);
    node.disc.setAttribute("ry", node.size * 0.31);
    if (node.strike) {
      const half = node.labelText.getComputedTextLength() / 2 + 4;
      node.strike.setAttribute("x1", -half);
      node.strike.setAttribute("x2", half);
      node.strike.setAttribute("y1", labelY - 5);
      node.strike.setAttribute("y2", labelY - 5);
    }
  }
  for (const { from, to, path } of trace.edges) {
    const x = (to.x - from.x) / 3;
    const y = (to.y - from.y) / 3;
    path.setAttribute("d", trace.vertical
      ? `M${from.x} ${from.y} C${from.x} ${from.y + y} ${to.x} ${to.y - y} ${to.x} ${to.y}`
      : `M${from.x} ${from.y} C${from.x + x} ${from.y} ${to.x - x} ${to.y} ${to.x} ${to.y}`);
  }
  // The correction expands across the same foreshortened plane as the lenses.
  trace.reach = trace.vertical ? height * 1.18 : width * 0.86;
  for (const node of trace.nodes.values()) {
    const dx = (node.x - trace.source.x) / (trace.vertical ? 0.8 : 1);
    const dy = (node.y - trace.source.y) / (trace.vertical ? 1 : 0.62);
    node.contact = Math.hypot(dx, dy) / trace.reach * 2.8;
  }
  paintScene();
}

// All lens flares share one unit gradient, stretched into a footprint or a beam.
function glow(x, y, width, height, color, strength) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(width, height);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  light.addColorStop(0, color);
  light.addColorStop(0.32, color + "73");
  light.addColorStop(1, color + "00");
  ctx.globalAlpha *= strength;
  ctx.fillStyle = light;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// A bundle of fine filaments shares the cubic's centerline. A timed front
// travels down each actual edge, reaching both direct outputs before the rollup.
function drawSignal(edge, t, trace) {
  const { from, to } = edge;
  const vertical = trace.vertical;
  const len = vertical ? to.y - from.y : to.x - from.x;
  const bend = vertical ? to.x - from.x : to.y - from.y;
  const arrival = to.arrival;
  const launch = from.depth ? from.arrival + 0.08 : arrival - 1.02;
  const head = (t - launch) / (arrival - launch);
  const amplitude = Math.min(len * 0.088, trace.observed ? 59 : 32);
  const color = trace.wave ? red : ice;
  const phase = t * 3.3 + to.order * 0.9;
  const front = trace.wave ? clamp(head) : 0;
  ctx.save();
  ctx.translate(from.x, from.y);
  if (vertical) ctx.transform(0, 1, 1, 0, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  const shine = ctx.createLinearGradient(0, 0, len, 0);
  shine.addColorStop(0, from.depth ? color : ember);
  if (trace.wave) {
    shine.addColorStop(front, red);
    shine.addColorStop(Math.min(1, front + 0.03), "#365471");
  }
  shine.addColorStop(1, trace.wave && front < 1 ? "#365471" : color);
  const samples = Math.ceil(len / 6);
  const strength = trace.corrected ? 1 - 0.77 * ease((t - from.contact) / 0.68)
    : trace.inferred ? 0.08 + 0.92 * ease(head * 1.5) : 1;
  ctx.strokeStyle = shine;
  const stroke = (width, alpha) => {
    ctx.lineWidth = width;
    ctx.globalAlpha = strength * alpha;
    ctx.stroke();
  };
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(len / 3, 0, 2 * len / 3, bend, len, bend);
  stroke(amplitude * 1.6, 0.027);
  stroke(amplitude * 0.65, 0.055);
  stroke(5, 0.14);
  stroke(1.35, 0.7);
  const filaments = trace.observed ? 30 : 18;
  for (let i = 0; i < filaments; i++) {
    const k = i / filaments;
    if (i % 6 === 0) ctx.beginPath();
    for (let j = 0; j <= samples; j++) {
      const u = j / samples;
      const twist = tau * (u * (1.17 + k * 0.6) - k) - phase * 0.59;
      const fan = Math.sin(Math.PI * u) * (0.43 + 0.68 * k);
      const offset = (Math.sin(twist) + 0.38 * Math.sin(phase - u * 13 + i * 0.084)) * fan;
      const x = u * len;
      const y = bend * ease(u) + amplitude * offset;
      if (!j) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    if (i % 6 === 5) stroke(i === 5 ? 1.1 : 0.74, 0.42 - k * 0.19);
  }
  // Traveling highlights have a tapered tail. No looping packets after withdrawal.
  const tip = trace.observed ? (t * 0.57 + 0.48) % 1 : head;
  const bright = trace.wave ? "#ff8660" : "#96e8ff";
  if (tip > 0 && tip < 1 && !trace.corrected) {
    ctx.strokeStyle = bright;
    for (let i = 1; i <= 18; i++) {
      const u = tip - i * 0.013;
      if (u < 0 || u > 1) continue;
      ctx.beginPath();
      ctx.moveTo(len * u, bend * ease(u));
      ctx.lineTo(len * (u + 0.014), bend * ease(u + 0.014));
      stroke(3.5 - i * 0.16, (19 - i) / 19);
    }
    ctx.globalAlpha = 1;
    glow(tip * len, bend * ease(tip), 56, 21, bright, 0.94);
    glow(tip * len, bend * ease(tip), 46, 3, "#ffffff", 0.88);
  }
  ctx.fillStyle = bright;
  for (let i = 0; i < 42; i++) {
    const u = (i * 0.618 + t * (0.24 + 0.04 * (i % 6))) % 1;
    if (trace.wave && u > front) continue;
    const y = bend * ease(u) + amplitude * Math.sin(u * Math.PI) * (0.42 + i / 26) * Math.sin(i * 3.58 + u * 8 - t * 2);
    ctx.globalAlpha = strength * (0.25 + 0.52 * Math.sin(i + phase) ** 2);
    ctx.fillRect(len * u, y, i % 5 ? 1.4 : 3.5, 1.2);
  }
  ctx.restore();
}

function drawRelay(node, t, trace) {
  const source = !node.depth;
  const { size, arrival, wave } = node;
  const age = t - (trace.corrected ? node.contact : arrival);
  const strike = ease((age + 0.12) / 0.27);
  const accent = source || (trace.corrected && age > 0) ? ember : wave && age >= 0 ? red : ice;
  const impact = Math.exp(-Math.abs(age) * 5);
  const appear = trace.inferred && !source ? ease((age + 0.94) / 0.88) : 1;
  const intensity = trace.corrected && !source ? 1 - 0.56 * ease(age / 0.6) : wave ? mix(0.44, 1, strike) : 1;
  const scale = 0.78 + appear * 0.22 + 0.045 * impact;
  const y = node.y - (1 - appear) * 18 - Math.sin(t * 2 + node.x * 0.01) * size * 0.014;
  node.group.style.opacity = String(appear);
  if (node.strike) node.strike.style.transform = `scaleX(${strike})`;
  if (!ctx) return;
  ctx.save();
  ctx.translate(node.x, y);
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = intensity * (0.26 + 0.74 * appear);
  glow(0, 0, size * 1.07, size * 0.75, accent, 0.32 + impact * 0.32);
  glow(0, size * 0.23, size * 0.74, size * 0.26, accent, 0.63);
  ctx.save();
  ctx.translate(0, size * 0.1);
  ctx.scale(1, 0.51);
  ctx.strokeStyle = accent;
  function arc(radius, start, length, width, alpha) {
    ctx.beginPath();
    ctx.arc(0, 0, size * radius, start, start + length);
    ctx.lineWidth = width;
    ctx.globalAlpha = alpha * intensity;
    ctx.stroke();
  }
  arc(0.6, 0, tau, 1, 0.53);
  arc(0.67, 0, tau, 1, 0.21);
  arc(0.72, 0, tau, 0.8, 0.13);
  for (let i = 0; i < 3; i++) {
    const angle = tau * i / 3 + t * 0.64;
    arc(0.6, angle, 0.53, 2.8, 0.78);
    arc(0.67, -angle, 0.29, 1.8, 0.63);
  }
  if (age > 0 && age < 1.15) {
    const ring = 1 - (1 - age / 1.15) ** 3;
    arc(0.48 + ring * 0.7, 0, tau, 2, 0.8 * (1 - ring));
    arc(0.44 + ring * 0.6, 0, tau, 6, 0.29 * (1 - ring));
  }
  ctx.restore();
  if ((trace.corrected && source) || (wave && age > 0)) {
    const time = wave ? age : t;
    ctx.fillStyle = "#ffb16b";
    for (let i = 0; i < 55; i++) {
      const u = (i * 0.382 + time * 0.58) % 1;
      const a = i * 2.4 + t * 0.12;
      const r = size * (0.48 + u * (wave ? 0.56 : 0.22));
      ctx.globalAlpha = Math.sin(Math.PI * u) * (wave ? clamp(1.65 - age) : 1);
      ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r * 0.51 - size * u * 0.33, 1.4, 1.5 + u * 2);
    }
  }
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = intensity * appear;
  function plate(index) {
    ctx.drawImage(atlas, index % 4 * 512, Math.floor(index / 4) * 448, 512, 448,
      -size / 2, -size * 0.44, size, size * 0.875);
  }
  if (atlas.naturalWidth) {
    if (!wave || strike < 1) plate(node.symbol);
    if (wave && strike > 0) {
      ctx.globalAlpha = strike;
      plate(node.symbol + 3);
    }
  }
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = intensity * appear;
  const flare = 0.13 + impact * 0.6;
  glow(0, size * 0.29, size * 0.83, 4, accent, flare);
  if (impact > 0.01) glow(0, 0, size, size * 0.65, accent, impact * 0.52);
  ctx.restore();
}

// Widen the shot as the single observation branches out. The source stays
// attached to the signal, its label, and the etched rings during the move.
function openBranches(trace, t) {
  const { source, vertical, width, height } = trace;
  const { rest } = source;
  const u = ease(t / 0.92);
  source.x = mix(width * (vertical ? 0.5 : 0.235), rest.x, u);
  source.y = mix(height * (vertical ? 0.254 : 0.455), rest.y, u);
  source.size = mix(rest.size * 1.46 / 1.17, rest.size, u);
  source.group.setAttribute("transform", `translate(${source.x} ${source.y})`);
  source.labelText.setAttribute("y", rest.labelY + (source.size - rest.size) * (vertical ? -0.45 : 0.425));
}

function correctionFront(trace, t) {
  if (t > 3.6) return;
  ctx.save();
  ctx.translate(trace.source.x, trace.source.y);
  ctx.scale(trace.vertical ? 0.8 : 1, trace.vertical ? 1 : 0.62);
  ctx.globalCompositeOperation = "lighter";
  const r = trace.reach * (t / 2.8);
  const pulse = ctx.createRadialGradient(0, 0, 0, 0, 0, r + 1);
  pulse.addColorStop(0, "#ff642200");
  pulse.addColorStop(0.81, "#ff642205");
  pulse.addColorStop(0.98, "#ff642234");
  pulse.addColorStop(1, "#ffc58f00");
  ctx.fillStyle = pulse;
  ctx.globalAlpha = 1 - ease((t - 2.18) / 1.42);
  ctx.fillRect(-r, -r, r * 2, r * 2);
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(0, r - i * i * 4), 0, tau);
    ctx.strokeStyle = i === 0 ? "#ff9a57ae" : "#ff772639";
    ctx.stroke();
  }
  ctx.restore();
}

function paintScene() {
  const { trace, sequence, elapsed, reducedMotion } = state;
  if (!trace || !sequence) return;
  const t = (reducedMotion ? sequence.intervalMs : elapsed) / 1000;
  const active = phaseRail.querySelector(".is-active");
  const progress = reducedMotion ? 1 : elapsed / sequence.intervalMs;
  active.style.setProperty("--played", String(progress));
  const entering = state.index ? ease(t / 0.42) : 1;
  title.style.opacity = String(0.34 + 0.66 * entering);
  title.style.transform = entering === 1 ? "" : `translateY(${10 * (1 - entering)}px)`;
  if (ctx && atlas.naturalWidth && trace.inferred) openBranches(trace, t);
  if (ctx) {
    ctx.clearRect(0, 0, trace.width, trace.height);
    if (trace.corrected) correctionFront(trace, t);
    for (const edge of trace.edges) drawSignal(edge, t, trace);
  }
  graphLayer.classList.toggle("has-optics", Boolean(ctx && atlas.naturalWidth));
  for (const node of trace.nodes.values()) drawRelay(node, t, trace);
}

atlas.addEventListener("load", paintScene);
if ("ResizeObserver" in window) new ResizeObserver(sizeGraph).observe(field);
else window.addEventListener("resize", sizeGraph);
document.fonts.ready.then(sizeGraph);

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
      "Initial revision",
      lineage.correctionSourceIdentity === null ? "current" : "evidence",
    ),
  );
  if (lineage.correctionSourceIdentity !== null) {
    evidenceRail.append(
      makeEvidenceCard(
        lineage.correctionSourceIdentity,
        "Correction",
        "correction",
      ),
    );
  }
  for (const outputId of lineage.externalOutputIds) {
    const retracted = lineage.retractedExternalOutputIds.includes(outputId);
    evidenceRail.append(
      makeEvidenceCard(
        outputId,
        retracted ? "Retracted" : "Dependent",
        retracted ? "retracted" : "dependent",
      ),
    );
  }
}

function renderReasonCodes(frame) {
  reasonCodes.replaceChildren();
  for (const code of frame.lineage.correctionReasonCodes) {
    const item = document.createElement("li");
    item.className = "is-correction";
    item.textContent = code;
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
    item.style.removeProperty("--played");
    if (active) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
}

function currentFrame() {
  if (state.sequence === null) return null;
  const sceneId = state.sequence.frameOrder[state.index];
  return state.sequence.frames.find((frame) => frame.sceneId === sceneId) ?? null;
}

const jsonTokens = /(?<string>"(?:[^"\\]|\\.)*")|(?<value>-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/g;
const shellTokens = /(?<program>^\S+)|(?<option>--[\w-]+)|(?<path>\S+\/\S+)/g;

// Keep the source text intact and never interpret frame values as markup.
function highlight(code, text, pattern) {
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    const token = document.createElement("span");
    const end = match.index + match[0].length;
    const kind = match.groups.string && text[end] === ":"
      ? "key"
      : Object.keys(match.groups).find((name) => match.groups[name]);
    token.className = `syntax-${kind}`;
    token.textContent = match[0];
    fragment.append(text.slice(cursor, match.index), token);
    cursor = end;
  }
  fragment.append(text.slice(cursor));
  code.replaceChildren(fragment);
}

// Avoid building hundreds of syntax spans during playback with Evidence closed.
receipt.addEventListener("toggle", () => {
  if (receipt.open) highlight(rawFrame, rawFrame.textContent, jsonTokens);
});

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
  title.textContent = sceneTitle(frame);
  renderGraph(frame);
  renderDependencyList(frame);
  renderEvidenceRail(frame);
  renderReasonCodes(frame);
  const json = JSON.stringify(frame, null, 2);
  if (receipt.open) highlight(rawFrame, json, jsonTokens);
  else rawFrame.textContent = json;
  checksum.textContent = `SHA-256 · ${state.sequence.integrity.checksum}`;
  const provisionalFrame = state.sequence.frames.find(
    (candidate) => candidate.sceneId === "AGENT_INFERRED",
  );
  const retractedFrame = state.sequence.frames.find(
    (candidate) => candidate.sceneId === "MATCHFLIGHT_RETRACTED",
  );
  resolutionPathFrom.textContent = provisionalFrame.resolution.resolution.status;
  resolutionPathTo.textContent = retractedFrame.resolution.resolution.status;
  for (const status of [resolutionPathFrom, resolutionPathTo]) {
    if (status.textContent === frame.resolution.resolution.status) {
      status.setAttribute("aria-current", "step");
    } else {
      status.removeAttribute("aria-current");
    }
  }
  progress.value = frame.story.step;
  progress.textContent = `Scene ${frame.story.step} of ${state.sequence.frames.length}`;
  progress.setAttribute(
    "aria-label",
    `Scene ${frame.story.step} of ${state.sequence.frames.length}`,
  );
  announcement.textContent = frame.story.announcement;
}

function showScene(nextIndex) {
  if (!state.sequence) return;
  state.index = Math.max(0, Math.min(nextIndex, state.sequence.frameOrder.length - 1));
  if (state.ended && !state.reducedMotion) setPaused(false);
  state.ended = false;
  state.elapsed = state.paused ? state.sequence.intervalMs : 0;
  lastTick = null;
  renderScene();
  syncClock();
}

function togglePause() {
  if (!state.sequence) return;
  if (state.paused && state.elapsed >= state.sequence.intervalMs) {
    if (state.index === state.sequence.frameOrder.length - 1) return replay();
    state.elapsed = 0;
  }
  setPaused(!state.paused);
}

function replay() {
  if (!state.sequence) return;
  state.ended = false;
  setPaused(false);
  showScene(0);
}

function validationCategory(error) {
  if (error instanceof DemoContractError) return error.code;
  if (error instanceof Error && error.message.startsWith("HEALTH_BOUNDARY_INVALID")) {
    return "HEALTH_BOUNDARY_INVALID";
  }
  return "PUBLIC_CONTRACT_UNAVAILABLE";
}

function failClosed(error) {
  state.sequence = null;
  state.trace = null;
  syncClock();
  recorder.dataset.contractState = "error";
  recorder.hidden = true;
  for (const item of phaseRail.querySelectorAll(".is-active")) {
    item.classList.remove("is-active");
    item.removeAttribute("aria-current");
  }
  failureCategory.textContent = validationCategory(error);
  failure.hidden = false;
  supportingSections.forEach((section) => {
    section.hidden = true;
  });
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
  setPaused(state.paused);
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
    renderScene();
    syncClock();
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

  function setHeroPaused(value) {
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
      if (error.name === "NotAllowedError") setHeroPaused(true);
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
    setHeroPaused(!paused);
    syncPlayback();
  });
  motionPreference.addEventListener("change", () => {
    state.reducedMotion = motionPreference.matches;
    document.documentElement.dataset.motion = state.reducedMotion ? "reduced" : "full";
    if (state.reducedMotion) {
      state.elapsed = state.sequence?.intervalMs ?? 0;
      setPaused(true);
    }
    syncPlayback();
  });
  document.addEventListener("visibilitychange", () => {
    syncPlayback();
    syncClock();
  });
  if ("IntersectionObserver" in window) {
    const heroObserver = new IntersectionObserver(([entry]) => {
      heroInView = entry.isIntersecting;
      syncPlayback();
    });
    heroObserver.observe(video);
    const stageObserver = new IntersectionObserver(([entry]) => {
      state.inView = entry.intersectionRatio >= 0.58 ||
        entry.intersectionRect.height >= window.innerHeight * 0.58;
      syncClock();
    }, { threshold: [0, 0.25, 0.4, 0.58, 1] });
    stageObserver.observe(field);
  } else {
    syncPlayback();
  }
}

for (const button of document.querySelectorAll(".code-toolbar button")) {
  const code = requireElement(button.getAttribute("aria-controls"));
  const label = button.querySelector("span");
  if (code.matches(".language-bash")) highlight(code, code.textContent, shellTokens);
  let timer;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent);
      label.textContent = "Copied";
    } catch {
      window.getSelection()?.selectAllChildren(code);
      label.textContent = "Selected";
    }
    clearTimeout(timer);
    timer = setTimeout(() => { label.textContent = "Copy"; }, 2200);
  });
}

requireElement("watch-replay").addEventListener("click", replay);
phaseRail.querySelectorAll("button").forEach((button, index) => {
  button.addEventListener("click", () => showScene(index));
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
