import { z } from "zod";
import {
  EvidenceOpsResultSchema,
  type EvidenceMapProposal,
  type EvidenceMapper,
  type EvidenceOpsResult,
} from "./evidence-ops-contracts.js";

export type EvidenceOpsMilestone =
  | {
      type: "mapper.completed";
      mapper: Omit<EvidenceMapProposal, "map">;
    }
  | {
      type: "graph.validated";
      outputCount: number;
      edgeCount: number;
    }
  | {
      type: "revision.applied";
      retractedOutputCount: number;
    };

export type EvidenceOpsMilestoneObserver = (
  milestone: EvidenceOpsMilestone,
) => void;

export type EvidenceOpsFailureStage =
  | "mapper"
  | "graph_validation"
  | "revision";

export type EvidenceOpsFailureReasonCode =
  | "MAPPER_UNAVAILABLE"
  | "UNSAFE_PROPOSAL_BLOCKED"
  | "REVISION_REJECTED"
  | "UNEXPECTED_FAILURE";

export type EvidenceOpsEventInput =
  | { type: "request.accepted"; candidateOutputCount: number }
  | Extract<EvidenceOpsMilestone, { type: "mapper.completed" }>
  | Extract<EvidenceOpsMilestone, { type: "graph.validated" }>
  | Extract<EvidenceOpsMilestone, { type: "revision.applied" }>
  | { type: "run.completed"; result: EvidenceOpsResult }
  | {
      type: "run.failed";
      failedStage: EvidenceOpsFailureStage;
      reasonCode: EvidenceOpsFailureReasonCode;
      retryable: boolean;
      mapper: EvidenceMapper["descriptor"];
    };

const EvidenceMapperDescriptorSchema = z
  .object({
    provider: z.enum(["google-vertex-ai", "local-fixture"]),
    mode: z.enum(["vertex-ai", "fixture"]),
    model: z.string().min(1),
  })
  .strict();

const EvidenceMapperCompletedSchema = EvidenceMapperDescriptorSchema.extend({
  resolvedModelVersion: z.string().min(1).optional(),
  usage: z
    .object({
      promptTokenCount: z.number().int().nonnegative().optional(),
      candidatesTokenCount: z.number().int().nonnegative().optional(),
      totalTokenCount: z.number().int().nonnegative().optional(),
    })
    .strict()
    .optional(),
}).strict();

const RequestAcceptedInputSchema = z
  .object({
    type: z.literal("request.accepted"),
    candidateOutputCount: z.number().int().positive().max(12),
  })
  .strict();

const MapperCompletedInputSchema = z
  .object({
    type: z.literal("mapper.completed"),
    mapper: EvidenceMapperCompletedSchema,
  })
  .strict();

const GraphValidatedInputSchema = z
  .object({
    type: z.literal("graph.validated"),
    outputCount: z.number().int().positive().max(12),
    edgeCount: z.number().int().nonnegative(),
  })
  .strict();

const RevisionAppliedInputSchema = z
  .object({
    type: z.literal("revision.applied"),
    retractedOutputCount: z.number().int().nonnegative().max(12),
  })
  .strict();

const RunCompletedInputSchema = z
  .object({
    type: z.literal("run.completed"),
    result: EvidenceOpsResultSchema,
  })
  .strict();

const RunFailedInputSchema = z
  .object({
    type: z.literal("run.failed"),
    failedStage: z.enum(["mapper", "graph_validation", "revision"]),
    reasonCode: z.enum([
      "MAPPER_UNAVAILABLE",
      "UNSAFE_PROPOSAL_BLOCKED",
      "REVISION_REJECTED",
      "UNEXPECTED_FAILURE",
    ]),
    retryable: z.boolean(),
    mapper: EvidenceMapperDescriptorSchema,
  })
  .strict();

const EvidenceOpsEventInputSchema = z.discriminatedUnion("type", [
  RequestAcceptedInputSchema,
  MapperCompletedInputSchema,
  GraphValidatedInputSchema,
  RevisionAppliedInputSchema,
  RunCompletedInputSchema,
  RunFailedInputSchema,
]);

const EventEnvelopeShape = {
  formatVersion: z.literal("evidenceops-event/v1"),
  operationId: z.string().min(1),
  sequence: z.number().int().positive(),
  occurredAt: z.string().datetime(),
} as const;

export const EvidenceOpsEventSchema = z.discriminatedUnion("type", [
  RequestAcceptedInputSchema.extend(EventEnvelopeShape).strict(),
  MapperCompletedInputSchema.extend(EventEnvelopeShape).strict(),
  GraphValidatedInputSchema.extend(EventEnvelopeShape).strict(),
  RevisionAppliedInputSchema.extend(EventEnvelopeShape).strict(),
  RunCompletedInputSchema.extend(EventEnvelopeShape).strict(),
  RunFailedInputSchema.extend(EventEnvelopeShape).strict(),
]);

export type EvidenceOpsEvent = z.infer<typeof EvidenceOpsEventSchema>;

export function createEvidenceOpsEventFactory(options: {
  operationId: string;
  now?: () => Date;
}): (input: EvidenceOpsEventInput) => EvidenceOpsEvent {
  const operationId = z.string().min(1).parse(options.operationId);
  let sequence = 0;

  return (input) => {
    const payload = EvidenceOpsEventInputSchema.parse(input);
    const nextSequence = sequence + 1;
    const event = EvidenceOpsEventSchema.parse({
      ...payload,
      formatVersion: "evidenceops-event/v1",
      operationId,
      sequence: nextSequence,
      occurredAt: (options.now?.() ?? new Date()).toISOString(),
    });
    sequence = nextSequence;
    return event;
  };
}
