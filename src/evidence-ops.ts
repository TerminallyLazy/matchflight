import { randomUUID } from "node:crypto";
import { sha256Json } from "./canonical.js";
import {
  EvidenceMapSchema,
  EvidenceOpsRequestSchema,
  type EvidenceMap,
  type EvidenceMapper,
  type EvidenceOpsOperationLog,
  type EvidenceOpsResult,
} from "./evidence-ops-contracts.js";
import type { EvidenceOpsMilestoneObserver } from "./evidence-ops-events.js";
import { EvidenceRevisionTracker } from "./evidence-revision.js";

export class EvidenceOpsRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvidenceOpsRejectedError";
  }
}

async function awaitWithAbortSignal<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise<T>((resolvePromise, reject) => {
    let settled = false;
    const settle = (callback: () => void) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener("abort", onAbort);
      callback();
    };
    const onAbort = () => {
      settle(() => reject(signal.reason ?? new Error("EvidenceOps request aborted")));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => settle(() => resolvePromise(value)),
      (error: unknown) => settle(() => reject(error)),
    );
  });
}

function validateAndOrderMap(requestIds: readonly string[], input: unknown): EvidenceMap["outputs"] {
  const map = EvidenceMapSchema.parse(input);
  const requestIdSet = new Set(requestIds);
  const mappedIds = map.outputs.map(({ outputId }) => outputId);
  if (new Set(mappedIds).size !== mappedIds.length) {
    throw new EvidenceOpsRejectedError("Gemini evidence map contains duplicate output IDs");
  }
  const unknownIds = mappedIds.filter((id) => !requestIdSet.has(id));
  const missingIds = requestIds.filter((id) => !mappedIds.includes(id));
  if (unknownIds.length > 0) {
    throw new EvidenceOpsRejectedError(
      `Gemini evidence map contains unknown output IDs: ${unknownIds.join(", ")}`,
    );
  }
  if (missingIds.length > 0) {
    throw new EvidenceOpsRejectedError(
      `Gemini evidence map omitted output IDs: ${missingIds.join(", ")}`,
    );
  }

  const byId = new Map(map.outputs.map((output) => [output.outputId, output]));
  for (const output of map.outputs) {
    if (output.parentOutputIds.includes(output.outputId)) {
      throw new EvidenceOpsRejectedError(
        `Gemini evidence map contains a self dependency: ${output.outputId}`,
      );
    }
    const unknownParents = output.parentOutputIds.filter((id) => !byId.has(id));
    if (unknownParents.length > 0) {
      throw new EvidenceOpsRejectedError(
        `Gemini evidence map contains unknown parents for ${output.outputId}: ${unknownParents.join(", ")}`,
      );
    }
    if (new Set(output.parentOutputIds).size !== output.parentOutputIds.length) {
      throw new EvidenceOpsRejectedError(
        `Gemini evidence map repeats a parent for ${output.outputId}`,
      );
    }
  }

  const ordered: EvidenceMap["outputs"] = [];
  const remaining = new Map(byId);
  while (remaining.size > 0) {
    const ready = [...remaining.values()]
      .filter((output) => output.parentOutputIds.every((id) => !remaining.has(id)))
      .sort((left, right) => requestIds.indexOf(left.outputId) - requestIds.indexOf(right.outputId));
    if (ready.length === 0) {
      throw new EvidenceOpsRejectedError(
        "Gemini evidence map contains a dependency cycle",
      );
    }
    for (const output of ready) {
      ordered.push(output);
      remaining.delete(output.outputId);
    }
  }
  return ordered;
}

function impactedOutputIds(ordered: EvidenceMap["outputs"]): Set<string> {
  const impacted = new Set<string>();
  for (const output of ordered) {
    if (
      output.dependsOnSource ||
      output.parentOutputIds.some((parentId) => impacted.has(parentId))
    ) {
      impacted.add(output.outputId);
    }
  }
  return impacted;
}

export async function runEvidenceOps(
  input: unknown,
  options: {
    mapper: EvidenceMapper;
    now?: () => Date;
    runIdFactory?: () => string;
    onMilestone?: EvidenceOpsMilestoneObserver;
    signal?: AbortSignal;
  },
): Promise<EvidenceOpsResult> {
  const request = EvidenceOpsRequestSchema.parse(input);
  options.signal?.throwIfAborted();
  const proposal = await awaitWithAbortSignal(
    options.mapper.propose(
      request,
      options.signal ? { signal: options.signal } : undefined,
    ),
    options.signal,
  );
  options.signal?.throwIfAborted();
  if (
    proposal.provider !== options.mapper.descriptor.provider ||
    proposal.mode !== options.mapper.descriptor.mode ||
    proposal.model !== options.mapper.descriptor.model
  ) {
    throw new EvidenceOpsRejectedError(
      "evidence mapper provenance does not match its declared descriptor",
    );
  }
  options.onMilestone?.({
    type: "mapper.completed",
    mapper: {
      provider: proposal.provider,
      mode: proposal.mode,
      model: proposal.model,
      ...(proposal.resolvedModelVersion
        ? { resolvedModelVersion: proposal.resolvedModelVersion }
        : {}),
      ...(proposal.usage ? { usage: proposal.usage } : {}),
    },
  });
  const ordered = validateAndOrderMap(
    request.downstreamOutputs.map(({ outputId }) => outputId),
    proposal.map,
  );
  options.onMilestone?.({
    type: "graph.validated",
    outputCount: ordered.length,
    edgeCount: ordered.reduce(
      (count, output) =>
        count + output.parentOutputIds.length + (output.dependsOnSource ? 1 : 0),
      0,
    ),
  });
  const impacted = impactedOutputIds(ordered);
  const now = options.now?.() ?? new Date();
  const executedAt = now.toISOString();
  const tracker = new EvidenceRevisionTracker();
  const originalReceipt = tracker.ingest({
    formatVersion: "evidence-revision/v1",
    sourceKey: request.sourceKey,
    revision: 1,
    sourceText: request.originalSource,
  });
  if (originalReceipt.decision !== "ACCEPT") {
    throw new EvidenceOpsRejectedError("initial evidence revision was not accepted");
  }

  const candidates = new Map(
    request.downstreamOutputs.map((candidate) => [candidate.outputId, candidate]),
  );
  for (const output of ordered) {
    if (!impacted.has(output.outputId)) continue;
    const candidate = candidates.get(output.outputId)!;
    tracker.registerOutput({
      outputId: output.outputId,
      kind: candidate.kind,
      summary: candidate.summary,
      createdAt: executedAt,
      dependencies: output.dependsOnSource ? [originalReceipt.sourceIdentity] : [],
      parentOutputIds: output.parentOutputIds.filter((id) => impacted.has(id)),
    });
  }

  const correctedReceipt = tracker.ingest({
    formatVersion: "evidence-revision/v1",
    sourceKey: request.sourceKey,
    revision: 2,
    sourceText: request.correctedSource,
  });
  if (correctedReceipt.decision !== "RETRACT_DEPENDENTS") {
    throw new EvidenceOpsRejectedError(
      "corrected evidence did not produce a semantic supersession",
    );
  }
  options.onMilestone?.({
    type: "revision.applied",
    retractedOutputCount: correctedReceipt.retractedOutputIds.length,
  });
  const outputStates = new Map(
    tracker.state().outputs.map((output) => [output.outputId, output.status]),
  );
  const orderedByRequest = new Map(ordered.map((output) => [output.outputId, output]));
  const runDigest = sha256Json({
    requestDigest: sha256Json(request),
    receiptId: correctedReceipt.receiptId,
    executedAt,
  }).slice(0, 12);
  const runNonce = (options.runIdFactory?.() ?? randomUUID())
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 12);
  if (!runNonce) throw new Error("run ID factory returned no usable characters");
  const runId = `evidenceops-${runDigest}-${runNonce}`;

  return {
    formatVersion: "evidenceops-result/v1",
    runId,
    executedAt,
    workflowName: request.workflowName,
    sourceKey: request.sourceKey,
    mapper: {
      provider: proposal.provider,
      mode: proposal.mode,
      model: proposal.model,
      ...(proposal.resolvedModelVersion
        ? { resolvedModelVersion: proposal.resolvedModelVersion }
        : {}),
      ...(proposal.usage ? { usage: proposal.usage } : {}),
    },
    mapSummary: proposal.map.summary,
    revisions: {
      original: {
        revision: originalReceipt.revision,
        sourceIdentity: originalReceipt.sourceIdentity,
        semanticDigest: originalReceipt.semanticDigest,
      },
      corrected: {
        revision: correctedReceipt.revision,
        sourceIdentity: correctedReceipt.sourceIdentity,
        semanticDigest: correctedReceipt.semanticDigest,
      },
    },
    outputs: request.downstreamOutputs.map((candidate) => {
      const mapped = orderedByRequest.get(candidate.outputId)!;
      return {
        ...candidate,
        dependsOnSource: mapped.dependsOnSource,
        parentOutputIds: [...mapped.parentOutputIds],
        status: outputStates.get(candidate.outputId) ?? "unaffected",
      };
    }),
    outcome: {
      decision: "RETRACT_DEPENDENTS",
      reason: "SOURCE_SEMANTIC_SUPERSEDED",
      retractedOutputIds: [...correctedReceipt.retractedOutputIds],
    },
    receipt: {
      receiptId: correctedReceipt.receiptId,
      decision: correctedReceipt.decision,
      reasonCodes: correctedReceipt.reasonCodes,
      sourceIdentity: correctedReceipt.sourceIdentity,
      ...(correctedReceipt.supersedesSourceIdentity
        ? { supersedesSourceIdentity: correctedReceipt.supersedesSourceIdentity }
        : {}),
      retractedOutputIds: correctedReceipt.retractedOutputIds,
      scope: correctedReceipt.scope,
      financialAuthority: correctedReceipt.financialAuthority,
    },
    authority: {
      scope: "data_use_only",
      financialAuthority: false,
      canSign: false,
      canSettle: false,
      canMoveFunds: false,
      inputRetention: "none",
      rawCustomerTextLogged: false,
    },
  };
}

export function createEvidenceOpsOperationLog(input: {
  event: EvidenceOpsOperationLog["event"];
  runId: string;
  requestDigest: string;
  mapper: EvidenceMapper["descriptor"];
  candidateOutputCount: number;
  durationMs: number;
  result?: EvidenceOpsResult;
  error?: unknown;
}): EvidenceOpsOperationLog {
  const usage = input.result?.mapper.usage;
  return {
    event: input.event,
    runId: input.runId,
    requestDigest: input.requestDigest,
    mapperProvider: input.mapper.provider,
    mapperMode: input.mapper.mode,
    mapperModel: input.mapper.model,
    ...(input.result?.mapper.resolvedModelVersion
      ? { resolvedModelVersion: input.result.mapper.resolvedModelVersion }
      : {}),
    candidateOutputCount: input.candidateOutputCount,
    ...(input.result
      ? { retractedOutputCount: input.result.outcome.retractedOutputIds.length }
      : {}),
    durationMs: input.durationMs,
    ...(usage?.promptTokenCount === undefined
      ? {}
      : { promptTokenCount: usage.promptTokenCount }),
    ...(usage?.candidatesTokenCount === undefined
      ? {}
      : { candidatesTokenCount: usage.candidatesTokenCount }),
    ...(usage?.totalTokenCount === undefined
      ? {}
      : { totalTokenCount: usage.totalTokenCount }),
    ...(input.error
      ? {
          errorType:
            input.error instanceof Error ? input.error.constructor.name : "UnknownError",
        }
      : {}),
    rawCustomerTextLogged: false,
    financialAuthority: false,
  };
}
