import {
  IngestEnvelopeSchema,
  MatchFlightReportSchema,
  ExternalOutputRegistrationSchema,
  ReplayRegistrationSchema,
  type AgentOutput,
  type Decision,
  type EvidenceReceipt,
  type IngestEnvelope,
  type MatchFlightReport,
  type ReasonCode,
  type ScoreEvent,
  type SourceReference,
} from "./contracts.js";
import { canonicalJson, sha256Json, sha256Text } from "./canonical.js";
import { findTransitiveDependentOutputs } from "./retraction.js";

const DEFAULT_RULE_VERSION = "matchflight-rules/1.0.0";

interface EventRecord {
  envelope: IngestEnvelope;
  identity: string;
  sourceSha256: string;
  state: "pending" | "buffered" | "accepted" | "quarantined" | "superseded";
  supersededBy?: string;
}

interface ReceiptDraft {
  decision: Decision;
  reasons: ReasonCode[];
  dependentOutputIds?: string[];
  retractedOutputIds?: string[];
  supersedesSourceIdentity?: string;
}

function normalizedAction(value: string | undefined): string {
  return (value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function eventTimeIso(timestamp: number): string {
  const milliseconds = timestamp < 100_000_000_000 ? timestamp * 1_000 : timestamp;
  return new Date(milliseconds).toISOString();
}

function sourceIdentity(event: ScoreEvent): string {
  return `${event.fixtureId}:${event.connectionId}:${event.seq}`;
}

function sourceReference(event: ScoreEvent): SourceReference {
  return {
    fixtureId: event.fixtureId,
    connectionId: event.connectionId,
    seq: event.seq,
    eventId: event.id,
    identity: sourceIdentity(event),
  };
}

function soccerData(event: ScoreEvent): Record<string, unknown> {
  return (event.dataSoccer ?? {}) as Record<string, unknown>;
}

function refString(value: unknown, key: string): string | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = (value as Record<string, unknown>)[key];
  return typeof candidate === "string" ? candidate : undefined;
}

function refNumber(value: unknown, key: string): number | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const candidate = (value as Record<string, unknown>)[key];
  return typeof candidate === "number" ? candidate : undefined;
}

function withoutFingerprint(report: MatchFlightReport): Omit<MatchFlightReport, "reportFingerprint"> {
  const { reportFingerprint: _fingerprint, ...body } = report;
  return body;
}

export class MatchFlightEngine {
  readonly #ruleVersion: string;
  readonly #records: EventRecord[] = [];
  readonly #recordByIdentity = new Map<string, EventRecord>();
  readonly #lastSequenceByStream = new Map<string, number>();
  readonly #bufferedByStream = new Map<string, Map<number, EventRecord>>();
  readonly #receipts: EvidenceReceipt[] = [];
  readonly #outputs = new Map<string, AgentOutput>();
  readonly #inputHashes: string[] = [];
  readonly #maxBufferedPerStream: number;
  #latestTimestamp = 0;

  constructor(options: { ruleVersion?: string; maxBufferedPerStream?: number } = {}) {
    this.#ruleVersion = options.ruleVersion ?? DEFAULT_RULE_VERSION;
    this.#maxBufferedPerStream = options.maxBufferedPerStream ?? 256;
    if (!Number.isSafeInteger(this.#maxBufferedPerStream) || this.#maxBufferedPerStream < 1) {
      throw new TypeError("maxBufferedPerStream must be a positive safe integer");
    }
  }

  ingest(input: unknown): EvidenceReceipt {
    const envelope = IngestEnvelopeSchema.parse(input);
    const event = envelope.event;
    const identity = sourceIdentity(event);
    const sourceSha256 = sha256Text(canonicalJson(envelope));
    this.#inputHashes.push(sourceSha256);
    this.#latestTimestamp = Math.max(this.#latestTimestamp, event.ts);

    const existing = this.#recordByIdentity.get(identity);
    if (existing) {
      return this.#emitReceipt(envelope, sourceSha256, {
        decision: "QUARANTINE",
        reasons: [
          existing.sourceSha256 === sourceSha256
            ? "DUPLICATE_IDEMPOTENT"
            : "DUPLICATE_CONFLICT",
        ],
      });
    }

    const record: EventRecord = { envelope, identity, sourceSha256, state: "pending" };
    this.#records.push(record);
    this.#recordByIdentity.set(identity, record);

    const streamKey = `${event.fixtureId}:${event.connectionId}`;
    const lastSequence = this.#lastSequenceByStream.get(streamKey);
    if (lastSequence !== undefined && event.seq < lastSequence + 1) {
      record.state = "quarantined";
      return this.#emitReceipt(envelope, sourceSha256, {
        decision: "QUARANTINE",
        reasons: ["OUT_OF_ORDER"],
      });
    }

    if (lastSequence !== undefined && event.seq > lastSequence + 1) {
      const buffer = this.#bufferedByStream.get(streamKey) ?? new Map<number, EventRecord>();
      this.#bufferedByStream.set(streamKey, buffer);
      if (buffer.size < this.#maxBufferedPerStream) {
        record.state = "buffered";
        buffer.set(event.seq, record);
      } else {
        record.state = "quarantined";
        // The event was not retained for replay, so do not deduplicate a later retry.
        this.#recordByIdentity.delete(identity);
      }
      return this.#emitReceipt(envelope, sourceSha256, {
        decision: "QUARANTINE",
        reasons: ["SEQUENCE_GAP"],
      });
    }

    this.#lastSequenceByStream.set(streamKey, event.seq);
    const receipt = this.#processRecord(record);
    this.#drainBuffered(streamKey);
    return receipt;
  }

  #processRecord(record: EventRecord): EvidenceReceipt {
    const { envelope, sourceSha256 } = record;
    const event = envelope.event;
    if (envelope.proof?.status === "failed") {
      record.state = "quarantined";
      return this.#emitReceipt(envelope, sourceSha256, {
        decision: "QUARANTINE",
        reasons: ["PROOF_FAILED"],
      });
    }

    const action = normalizedAction(event.action);
    if (action === "action_amend" || action === "amend") {
      return this.#processAmendment(record);
    }

    if (action === "var_end") {
      const data = soccerData(event);
      if (
        normalizedAction(String(data.Outcome ?? "")) === "overturned" &&
        normalizedAction(String(data.Type ?? "")) === "goal"
      ) {
        return this.#processOverturnedGoal(record);
      }
    }

    const reasons: ReasonCode[] = ["SOURCE_ACCEPTED"];
    record.state = "accepted";

    if (
      action === "halftime_finalised" &&
      this.#records.slice(0, -1).some(
        (candidate) =>
          candidate.envelope.event.fixtureId === event.fixtureId &&
          normalizedAction(candidate.envelope.event.action) === action,
      )
    ) {
      reasons.push("REPEATED_PHASE_MARKER");
    }

    const dependentOutputIds: string[] = [];
    if (action === "goal") {
      const output = this.#createGoalOutput(record);
      dependentOutputIds.push(output.outputId);
    }

    return this.#emitReceipt(envelope, sourceSha256, {
      decision: "ACCEPT_AS_PROVISIONAL",
      reasons,
      dependentOutputIds,
    });
  }

  #drainBuffered(streamKey: string): void {
    const buffer = this.#bufferedByStream.get(streamKey);
    if (!buffer) return;
    let lastSequence = this.#lastSequenceByStream.get(streamKey);
    while (lastSequence !== undefined) {
      const nextSequence = lastSequence + 1;
      const next = buffer.get(nextSequence);
      if (!next) break;
      buffer.delete(nextSequence);
      this.#lastSequenceByStream.set(streamKey, nextSequence);
      this.#processRecord(next);
      lastSequence = nextSequence;
    }
    if (buffer.size === 0) this.#bufferedByStream.delete(streamKey);
  }

  ingestMany(inputs: readonly unknown[]): MatchFlightReport {
    for (const input of inputs) {
      const registration = ReplayRegistrationSchema.safeParse(input);
      if (registration.success) {
        this.registerOutput(registration.data.registerOutput);
      } else {
        this.ingest(input);
      }
    }
    return this.report();
  }

  registerOutput(input: unknown): AgentOutput {
    const registration = ExternalOutputRegistrationSchema.parse(input);
    if (this.#outputs.has(registration.outputId)) {
      throw new Error(`output ${registration.outputId} is already registered`);
    }

    const unknownDependencies = registration.dependencies.filter(
      (identity) => !this.#recordByIdentity.has(identity),
    );
    if (unknownDependencies.length > 0) {
      throw new Error(`unknown source dependencies: ${unknownDependencies.join(", ")}`);
    }
    const supersededDependencies = registration.dependencies.filter(
      (identity) => this.#recordByIdentity.get(identity)?.supersededBy !== undefined,
    );
    if (supersededDependencies.length > 0) {
      throw new Error(`superseded source dependencies: ${supersededDependencies.join(", ")}`);
    }
    const unacceptedDependencies = registration.dependencies.filter(
      (identity) => this.#recordByIdentity.get(identity)?.state !== "accepted",
    );
    if (unacceptedDependencies.length > 0) {
      throw new Error(`unaccepted source dependencies: ${unacceptedDependencies.join(", ")}`);
    }
    const unknownParents = registration.parentOutputIds.filter(
      (outputId) => !this.#outputs.has(outputId),
    );
    if (unknownParents.length > 0) {
      throw new Error(`unknown parent outputs: ${unknownParents.join(", ")}`);
    }
    const retractedParents = registration.parentOutputIds.filter(
      (outputId) => this.#outputs.get(outputId)?.status === "retracted",
    );
    if (retractedParents.length > 0) {
      throw new Error(`retracted parent outputs: ${retractedParents.join(", ")}`);
    }

    const output: AgentOutput = {
      ...registration,
      origin: "external-agent",
      status: "active",
    };
    this.#outputs.set(output.outputId, output);
    this.#inputHashes.push(sha256Json({ registerOutput: registration }));
    this.#latestTimestamp = Math.max(this.#latestTimestamp, Date.parse(registration.createdAt));
    return output;
  }

  report(): MatchFlightReport {
    const receipts = [...this.#receipts];
    const outputs = [...this.#outputs.values()].sort((a, b) =>
      a.outputId.localeCompare(b.outputId),
    );
    const counts = {
      accepted: receipts.filter((receipt) => receipt.decision.startsWith("ACCEPT_")).length,
      quarantined: receipts.filter((receipt) => receipt.decision === "QUARANTINE").length,
      retracted: receipts.filter((receipt) => receipt.decision === "RETRACT_DEPENDENTS").length,
      escalated: receipts.filter((receipt) => receipt.decision === "ESCALATE_FOR_REVIEW").length,
    };

    const body = {
      formatVersion: "matchflight-report/v1" as const,
      ruleVersion: this.#ruleVersion,
      scope: "data_use_only" as const,
      financialAuthority: false as const,
      generatedAt: eventTimeIso(this.#latestTimestamp),
      inputCount: this.#inputHashes.length,
      inputDigest: sha256Text(this.#inputHashes.join("\n")),
      counts,
      receipts,
      outputs,
    };

    return MatchFlightReportSchema.parse({
      ...body,
      reportFingerprint: sha256Json(body),
    });
  }

  #processAmendment(record: EventRecord): EvidenceReceipt {
    const target = this.#findAmendmentTarget(record);
    if (!target) {
      record.state = "quarantined";
      return this.#emitReceipt(record.envelope, record.sourceSha256, {
        decision: "ESCALATE_FOR_REVIEW",
        reasons: ["AMEND_TARGET_UNKNOWN"],
      });
    }

    return this.#retractTarget(record, target, "AMEND_TARGET_FOUND");
  }

  #processOverturnedGoal(record: EventRecord): EvidenceReceipt {
    const event = record.envelope.event;
    const participant = refNumber(soccerData(event), "Participant") ?? event.participant;
    const candidates = [...this.#records]
      .reverse()
      .filter(
        (candidate) =>
          candidate.identity !== record.identity &&
          candidate.state === "accepted" &&
          candidate.envelope.event.fixtureId === event.fixtureId &&
          normalizedAction(candidate.envelope.event.action) === "goal" &&
          candidate.supersededBy === undefined &&
          (participant === undefined ||
            candidate.envelope.event.participant === participant ||
            refNumber(soccerData(candidate.envelope.event), "Participant") === participant),
      );

    if (candidates.length !== 1) {
      record.state = "quarantined";
      return this.#emitReceipt(record.envelope, record.sourceSha256, {
        decision: "ESCALATE_FOR_REVIEW",
        reasons: ["VAR_TARGET_UNKNOWN"],
      });
    }

    return this.#retractTarget(record, candidates[0]!, "VAR_GOAL_OVERTURNED");
  }

  #findAmendmentTarget(record: EventRecord): EventRecord | undefined {
    const event = record.envelope.event;
    const previous = soccerData(event).Previous;
    const previousId = refNumber(previous, "Id");
    const previousAction = normalizedAction(refString(previous, "Action"));
    const previousParticipant = refNumber(previous, "Participant");
    const previousMinutes = refNumber(previous, "Minutes");

    const candidates = [...this.#records]
      .reverse()
      .filter((candidate) => {
        if (
          candidate.identity === record.identity ||
          candidate.state !== "accepted" ||
          candidate.supersededBy !== undefined
        ) return false;
        const candidateEvent = candidate.envelope.event;
        if (candidateEvent.fixtureId !== event.fixtureId) return false;
        if (previousId !== undefined && candidateEvent.id !== previousId) return false;
        if (previousAction && normalizedAction(candidateEvent.action) !== previousAction) return false;
        const candidateData = soccerData(candidateEvent);
        if (
          previousParticipant !== undefined &&
          candidateEvent.participant !== previousParticipant &&
          refNumber(candidateData, "Participant") !== previousParticipant
        ) return false;
        if (
          previousMinutes !== undefined &&
          refNumber(candidateData, "Minutes") !== previousMinutes
        ) return false;
        return previousId !== undefined || Boolean(previousAction) || previousParticipant !== undefined;
      });
    return candidates.length === 1 ? candidates[0] : undefined;
  }

  #retractTarget(
    correction: EventRecord,
    target: EventRecord,
    reason: "AMEND_TARGET_FOUND" | "VAR_GOAL_OVERTURNED",
  ): EvidenceReceipt {
    correction.state = "accepted";
    target.state = "superseded";
    target.supersededBy = correction.identity;
    const dependentOutputs = findTransitiveDependentOutputs(
      this.#outputs.values(),
      target.identity,
    );
    const draft: ReceiptDraft = {
      decision: "RETRACT_DEPENDENTS",
      reasons: [reason],
      dependentOutputIds: dependentOutputs.map((output) => output.outputId),
      retractedOutputIds: dependentOutputs.map((output) => output.outputId),
      supersedesSourceIdentity: target.identity,
    };
    const receipt = this.#emitReceipt(correction.envelope, correction.sourceSha256, draft);

    for (const output of dependentOutputs) {
      this.#outputs.set(output.outputId, {
        ...output,
        status: "retracted",
        retractedByReceiptId: receipt.receiptId,
      });
      const retractionOutput: AgentOutput = {
        outputId: sha256Json({ kind: "retraction", receiptId: receipt.receiptId, outputId: output.outputId }),
        kind: "retraction",
        status: "active",
        summary: `Retract ${output.outputId}: source ${target.identity} was superseded by ${correction.identity}.`,
        createdAt: eventTimeIso(correction.envelope.event.ts),
        dependencies: [target.identity, correction.identity],
        parentOutputIds: [output.outputId],
        origin: "matchflight",
      };
      this.#outputs.set(retractionOutput.outputId, retractionOutput);
    }

    return receipt;
  }

  #createGoalOutput(record: EventRecord): AgentOutput {
    const event = record.envelope.event;
    const data = soccerData(event);
    const participant = event.participant ?? refNumber(data, "Participant");
    const minutes = refNumber(data, "Minutes");
    const output: AgentOutput = {
      outputId: sha256Json({ kind: "goal-observation", sourceIdentity: record.identity }),
      kind: "goal-observation",
      origin: "matchflight",
      status: "active",
      summary: `Goal observed${participant === undefined ? "" : ` for participant ${participant}`}${minutes === undefined ? "" : ` at minute ${minutes}`}.`,
      createdAt: eventTimeIso(event.ts),
      dependencies: [record.identity],
      parentOutputIds: [],
    };
    this.#outputs.set(output.outputId, output);
    return output;
  }

  #emitReceipt(
    envelope: IngestEnvelope,
    sourceSha256: string,
    draft: ReceiptDraft,
  ): EvidenceReceipt {
    const event = envelope.event;
    const body = {
      decision: draft.decision,
      scope: "data_use_only" as const,
      financialAuthority: false as const,
      createdAt: eventTimeIso(event.ts),
      ruleVersion: this.#ruleVersion,
      source: envelope.source,
      sourceReference: sourceReference(event),
      sourceSha256,
      proofStatus: envelope.proof?.status ?? "not-requested",
      proof: envelope.proof ?? { status: "not-requested" as const },
      reasonCodes: draft.reasons,
      dependentOutputIds: draft.dependentOutputIds ?? [],
      retractedOutputIds: draft.retractedOutputIds ?? [],
      ...(draft.supersedesSourceIdentity
        ? { supersedesSourceIdentity: draft.supersedesSourceIdentity }
        : {}),
    };
    const receipt = {
      receiptId: sha256Json(body),
      ...body,
    } satisfies EvidenceReceipt;
    this.#receipts.push(receipt);
    return receipt;
  }
}

export function replay(inputs: readonly unknown[]): MatchFlightReport {
  return new MatchFlightEngine().ingestMany(inputs);
}

export function verifyReport(input: unknown): {
  valid: boolean;
  expectedFingerprint: string;
  actualFingerprint: string;
} {
  const report = MatchFlightReportSchema.parse(input);
  const expectedFingerprint = sha256Json(withoutFingerprint(report));
  return {
    valid: expectedFingerprint === report.reportFingerprint,
    expectedFingerprint,
    actualFingerprint: report.reportFingerprint,
  };
}
