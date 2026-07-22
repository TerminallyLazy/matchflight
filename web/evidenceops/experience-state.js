const MILESTONE_TYPES = new Set([
  "request.accepted",
  "mapper.completed",
  "graph.validated",
  "revision.applied",
]);

function copyRuntime(runtime) {
  if (runtime === null || typeof runtime !== "object" || Array.isArray(runtime)) {
    return runtime ?? null;
  }

  const copy = { ...runtime };
  if (
    copy.deployment !== null &&
    typeof copy.deployment === "object" &&
    !Array.isArray(copy.deployment)
  ) {
    copy.deployment = Object.freeze({ ...copy.deployment });
  }
  return Object.freeze(copy);
}

function freezeState(values) {
  return Object.freeze({
    view: values.view,
    mode: values.mode,
    runtime: values.runtime,
    operationId: values.operationId,
    completedStages: Object.freeze([...values.completedStages]),
    result: values.result,
    error: values.error,
  });
}

function illegalTransition(state, action) {
  const view = typeof state?.view === "string" ? state.view : "unknown";
  const type = typeof action?.type === "string" ? action.type : "unknown";
  throw new Error(
    `illegal EvidenceOps transition from view "${view}" for action "${type}"`,
  );
}

function requireView(state, action, allowedViews) {
  if (!allowedViews.includes(state?.view)) illegalTransition(state, action);
}

function requireMode(state, action, mode) {
  if (mode !== "vertex-ai" && mode !== "fixture") {
    illegalTransition(state, action);
  }
  return mode;
}

export function createExperienceState() {
  return freezeState({
    view: "checking",
    mode: null,
    runtime: null,
    operationId: null,
    completedStages: [],
    result: null,
    error: null,
  });
}

export function transitionExperience(state, action) {
  if (state === null || typeof state !== "object") {
    illegalTransition(state, action);
  }

  switch (action?.type) {
    case "HEALTH_CHECK_STARTED":
      requireView(state, action, [
        "checking",
        "ready",
        "complete",
        "editing",
        "error",
      ]);
      return freezeState({
        ...state,
        view: "checking",
        operationId: null,
        completedStages: [],
        result: null,
        error: null,
      });

    case "HEALTH_READY": {
      requireView(state, action, ["checking", "error"]);
      const runtime = copyRuntime(action.runtime);
      const mode = requireMode(state, action, runtime?.mode);
      return freezeState({
        view: "ready",
        mode,
        runtime,
        operationId: null,
        completedStages: [],
        result: null,
        error: null,
      });
    }

    case "HEALTH_UNAVAILABLE":
      requireView(state, action, ["checking", "ready"]);
      return freezeState({
        ...state,
        view: "error",
        error: action.error ?? new Error("EvidenceOps runtime unavailable."),
      });

    case "OPEN_EDITOR":
      requireView(state, action, ["ready", "complete", "error"]);
      return freezeState({ ...state, view: "editing" });

    case "RUN_STARTED":
      requireView(state, action, ["ready", "editing", "complete", "error"]);
      return freezeState({
        view: "running",
        mode: requireMode(state, action, action.mode),
        runtime: state.runtime,
        operationId: null,
        completedStages: [],
        result: null,
        error: null,
      });

    case "MILESTONE_RECEIVED": {
      requireView(state, action, ["running"]);
      const event =
        action.event !== null && typeof action.event === "object"
          ? action.event
          : null;
      const stage = event?.type ?? action.stage;
      const operationId = event?.operationId ?? action.operationId ?? null;
      if (
        !MILESTONE_TYPES.has(stage) ||
        typeof operationId !== "string" ||
        operationId.trim() === "" ||
        (state.operationId !== null && state.operationId !== operationId) ||
        state.completedStages.includes(stage)
      ) {
        illegalTransition(state, action);
      }
      return freezeState({
        ...state,
        operationId,
        completedStages: [...state.completedStages, stage],
      });
    }

    case "RUN_COMPLETED":
      requireView(state, action, ["running"]);
      return freezeState({
        ...state,
        view: "cascade",
        result: action.result,
        error: null,
      });

    case "CASCADE_FINISHED":
      requireView(state, action, ["cascade"]);
      return freezeState({ ...state, view: "complete" });

    case "RUN_FAILED": {
      requireView(state, action, ["running"]);
      const error = action.error ?? new Error("EvidenceOps run failed.");
      const operationId =
        typeof error?.operationId === "string"
          ? error.operationId
          : action.operationId ?? state.operationId;
      return freezeState({
        ...state,
        view: "error",
        operationId,
        error,
      });
    }

    case "RESET_READY":
      requireView(state, action, ["complete", "editing", "error"]);
      return freezeState({
        view: "ready",
        mode: state.mode,
        runtime: state.runtime,
        operationId: null,
        completedStages: [],
        result: null,
        error: null,
      });

    default:
      return illegalTransition(state, action);
  }
}
