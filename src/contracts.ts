import { z } from "zod";

const NonNegativeInteger = z.number().int().nonnegative();

export const SoccerUpdateReferenceSchema = z
  .object({
    Action: z.string().optional(),
    Minutes: NonNegativeInteger.optional(),
    Participant: NonNegativeInteger.optional(),
    Outcome: z.string().optional(),
    Type: z.string().optional(),
  })
  .passthrough();

export const SoccerDataSchema = z
  .object({
    Action: z.string().optional(),
    Minutes: NonNegativeInteger.optional(),
    Participant: NonNegativeInteger.optional(),
    Outcome: z.string().optional(),
    Type: z.string().optional(),
    Previous: SoccerUpdateReferenceSchema.optional(),
    New: SoccerUpdateReferenceSchema.optional(),
  })
  .passthrough();

export const ScoreEventSchema = z
  .object({
    fixtureId: NonNegativeInteger,
    gameState: z.string(),
    startTime: NonNegativeInteger,
    isTeam: z.boolean(),
    fixtureGroupId: NonNegativeInteger,
    competitionId: NonNegativeInteger,
    countryId: NonNegativeInteger,
    sportId: NonNegativeInteger,
    participant1IsHome: z.boolean(),
    participant2Id: NonNegativeInteger,
    participant1Id: NonNegativeInteger,
    action: z.string().min(1),
    id: NonNegativeInteger,
    ts: NonNegativeInteger,
    connectionId: NonNegativeInteger,
    seq: NonNegativeInteger,
    confirmed: z.boolean().optional(),
    participant: NonNegativeInteger.optional(),
    dataSoccer: SoccerDataSchema.optional(),
    stats: z.record(z.string(), z.unknown()).optional(),
  })
  .passthrough();

export const ProofStatusSchema = z.enum([
  "not-requested",
  "shape-valid",
  "failed",
]);

export const ProofObservationSchema = z.object({
  status: ProofStatusSchema,
  method: z.string().optional(),
  network: z.enum(["mainnet", "devnet", "synthetic"]).optional(),
  slot: NonNegativeInteger.optional(),
  reason: z.string().optional(),
});

const PersistedProofObservationSchema = ProofObservationSchema.strict();

export const IngestEnvelopeSchema = z.object({
  source: z.enum(["txline-live", "txline-historical", "synthetic"]),
  event: ScoreEventSchema,
  proof: ProofObservationSchema.optional(),
});

export const DecisionSchema = z.enum([
  "ACCEPT_AS_PROVISIONAL",
  "QUARANTINE",
  "RETRACT_DEPENDENTS",
  "ESCALATE_FOR_REVIEW",
]);

export const ReasonCodeSchema = z.enum([
  "SOURCE_ACCEPTED",
  "PROOF_FAILED",
  "DUPLICATE_IDEMPOTENT",
  "DUPLICATE_CONFLICT",
  "SEQUENCE_GAP",
  "OUT_OF_ORDER",
  "REPEATED_PHASE_MARKER",
  "AMEND_TARGET_FOUND",
  "AMEND_TARGET_UNKNOWN",
  "VAR_GOAL_OVERTURNED",
  "VAR_TARGET_UNKNOWN",
]);

export const SourceReferenceSchema = z.object({
  fixtureId: NonNegativeInteger,
  connectionId: NonNegativeInteger,
  seq: NonNegativeInteger,
  eventId: NonNegativeInteger,
  identity: z.string(),
}).strict();

export const AgentOutputSchema = z.object({
  outputId: z.string(),
  kind: z.string().min(1),
  origin: z.enum(["matchflight", "external-agent"]),
  status: z.enum(["active", "retracted"]),
  summary: z.string(),
  createdAt: z.string().datetime(),
  dependencies: z.array(z.string()),
  parentOutputIds: z.array(z.string()),
  retractedByReceiptId: z.string().optional(),
}).strict();

export const ExternalOutputRegistrationSchema = z
  .object({
    outputId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9._:-]+$/),
    kind: z.string().min(1).max(80),
    summary: z.string().min(1).max(500),
    createdAt: z.string().datetime(),
    dependencies: z.array(z.string()).max(64).default([]),
    parentOutputIds: z.array(z.string()).max(64).default([]),
  })
  .refine(
    (registration) =>
      registration.dependencies.length > 0 || registration.parentOutputIds.length > 0,
    { message: "an external output must depend on source evidence or another registered output" },
  );

export const ReplayRegistrationSchema = z.object({
  registerOutput: ExternalOutputRegistrationSchema,
});

export const EvidenceReceiptSchema = z.object({
  receiptId: z.string(),
  decision: DecisionSchema,
  scope: z.literal("data_use_only"),
  financialAuthority: z.literal(false),
  createdAt: z.string().datetime(),
  ruleVersion: z.string(),
  source: z.enum(["txline-live", "txline-historical", "synthetic"]),
  sourceReference: SourceReferenceSchema,
  sourceSha256: z.string().regex(/^[a-f0-9]{64}$/),
  proofStatus: ProofStatusSchema,
  proof: PersistedProofObservationSchema,
  reasonCodes: z.array(ReasonCodeSchema),
  dependentOutputIds: z.array(z.string()),
  retractedOutputIds: z.array(z.string()),
  supersedesSourceIdentity: z.string().optional(),
}).strict();

export const MatchFlightReportSchema = z.object({
  formatVersion: z.literal("matchflight-report/v1"),
  ruleVersion: z.string(),
  scope: z.literal("data_use_only"),
  financialAuthority: z.literal(false),
  generatedAt: z.string().datetime(),
  inputCount: NonNegativeInteger,
  inputDigest: z.string().regex(/^[a-f0-9]{64}$/),
  counts: z.object({
    accepted: NonNegativeInteger,
    quarantined: NonNegativeInteger,
    retracted: NonNegativeInteger,
    escalated: NonNegativeInteger,
  }).strict(),
  receipts: z.array(EvidenceReceiptSchema),
  outputs: z.array(AgentOutputSchema),
  reportFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export type ScoreEvent = z.infer<typeof ScoreEventSchema>;
export type IngestEnvelope = z.infer<typeof IngestEnvelopeSchema>;
export type ProofStatus = z.infer<typeof ProofStatusSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type ReasonCode = z.infer<typeof ReasonCodeSchema>;
export type SourceReference = z.infer<typeof SourceReferenceSchema>;
export type AgentOutput = z.infer<typeof AgentOutputSchema>;
export type ExternalOutputRegistration = z.infer<typeof ExternalOutputRegistrationSchema>;
export type EvidenceReceipt = z.infer<typeof EvidenceReceiptSchema>;
export type MatchFlightReport = z.infer<typeof MatchFlightReportSchema>;
