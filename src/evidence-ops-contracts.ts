import { z } from "zod";

const IdentifierSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/);

export const EvidenceOpsOutputCandidateSchema = z
  .object({
    outputId: IdentifierSchema,
    kind: z.string().min(1).max(80),
    summary: z.string().min(1).max(500),
  })
  .strict();

export const EvidenceOpsRequestSchema = z
  .object({
    formatVersion: z.literal("evidenceops-request/v1"),
    workflowName: z.string().trim().min(1).max(120),
    sourceKey: IdentifierSchema,
    originalSource: z.string().trim().min(1).max(10_000),
    correctedSource: z.string().trim().min(1).max(10_000),
    downstreamOutputs: z
      .array(EvidenceOpsOutputCandidateSchema)
      .min(1)
      .max(12),
  })
  .strict()
  .superRefine((request, context) => {
    if (request.originalSource === request.correctedSource) {
      context.addIssue({
        code: "custom",
        message: "correctedSource must differ from originalSource",
        path: ["correctedSource"],
      });
    }
    const ids = request.downstreamOutputs.map(({ outputId }) => outputId);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({
        code: "custom",
        message: "downstream output IDs must be unique",
        path: ["downstreamOutputs"],
      });
    }
  });

export const EvidenceMapOutputSchema = z
  .object({
    outputId: IdentifierSchema,
    dependsOnSource: z.boolean(),
    parentOutputIds: z.array(IdentifierSchema).max(12),
  })
  .strict();

export const EvidenceMapSchema = z
  .object({
    formatVersion: z.literal("evidence-map/v1"),
    summary: z.string().trim().min(1).max(500),
    outputs: z.array(EvidenceMapOutputSchema).min(1).max(12),
  })
  .strict();

export const GEMINI_EVIDENCE_MAP_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["formatVersion", "summary", "outputs"],
  properties: {
    formatVersion: { type: "string", enum: ["evidence-map/v1"] },
    summary: { type: "string", minLength: 1, maxLength: 500 },
    outputs: {
      type: "array",
      minItems: 1,
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["outputId", "dependsOnSource", "parentOutputIds"],
        properties: {
          outputId: { type: "string", minLength: 1, maxLength: 128 },
          dependsOnSource: { type: "boolean" },
          parentOutputIds: {
            type: "array",
            maxItems: 12,
            items: { type: "string", minLength: 1, maxLength: 128 },
          },
        },
      },
    },
  },
} as const;

export type EvidenceOpsRequest = z.infer<typeof EvidenceOpsRequestSchema>;
export type EvidenceMap = z.infer<typeof EvidenceMapSchema>;
export type EvidenceMapOutput = z.infer<typeof EvidenceMapOutputSchema>;

export interface EvidenceMapperUsage {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

export interface EvidenceMapProposal {
  provider: "google-vertex-ai" | "local-fixture";
  mode: "vertex-ai" | "fixture";
  model: string;
  resolvedModelVersion?: string;
  map: EvidenceMap;
  usage?: EvidenceMapperUsage;
}

export interface EvidenceMapper {
  readonly descriptor: {
    provider: EvidenceMapProposal["provider"];
    mode: EvidenceMapProposal["mode"];
    model: string;
  };
  propose(request: EvidenceOpsRequest): Promise<EvidenceMapProposal>;
}

export interface EvidenceOpsResult {
  formatVersion: "evidenceops-result/v1";
  runId: string;
  executedAt: string;
  workflowName: string;
  sourceKey: string;
  mapper: Omit<EvidenceMapProposal, "map">;
  mapSummary: string;
  revisions: {
    original: { revision: number; sourceIdentity: string; semanticDigest: string };
    corrected: { revision: number; sourceIdentity: string; semanticDigest: string };
  };
  outputs: Array<{
    outputId: string;
    kind: string;
    summary: string;
    dependsOnSource: boolean;
    parentOutputIds: string[];
    status: "unaffected" | "active" | "retracted";
  }>;
  outcome: {
    decision: "RETRACT_DEPENDENTS";
    reason: "SOURCE_SEMANTIC_SUPERSEDED";
    retractedOutputIds: string[];
  };
  receipt: {
    receiptId: string;
    decision: "RETRACT_DEPENDENTS";
    reasonCodes: string[];
    sourceIdentity: string;
    supersedesSourceIdentity?: string;
    retractedOutputIds: string[];
    scope: "data_use_only";
    financialAuthority: false;
  };
  authority: {
    scope: "data_use_only";
    financialAuthority: false;
    canSign: false;
    canSettle: false;
    canMoveFunds: false;
    inputRetention: "none";
    rawCustomerTextLogged: false;
  };
}

export interface EvidenceOpsOperationLog {
  event: "evidenceops.completed" | "evidenceops.failed";
  runId: string;
  requestDigest: string;
  mapperProvider: "google-vertex-ai" | "local-fixture";
  mapperMode: "vertex-ai" | "fixture";
  mapperModel: string;
  resolvedModelVersion?: string;
  candidateOutputCount: number;
  retractedOutputCount?: number;
  durationMs: number;
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
  errorType?: string;
  rawCustomerTextLogged: false;
  financialAuthority: false;
}
