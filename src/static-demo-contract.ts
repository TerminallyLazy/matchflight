import { z } from "zod";
import { sha256Json } from "./canonical.js";
import { MatchFlightReportSchema } from "./contracts.js";
import { verifyReport } from "./engine.js";
import { PredictionResolutionProjectionSchema } from "./prediction-resolution.js";

export const STATIC_DEMO_FRAME_ORDER = [
  "AGENT_OBSERVED",
  "AGENT_INFERRED",
  "SOURCE_CORRECTED",
  "MATCHFLIGHT_RETRACTED",
] as const;

const IdentifierSchema = z.string().min(1).max(256);
const AuthorityBoundarySchema = z.object({
  scope: z.literal("data_use_only"),
  financialAuthority: z.literal(false),
  canTrade: z.literal(false),
  canSign: z.literal(false),
  canSettle: z.literal(false),
  canVerifySettlement: z.literal(false),
}).strict();

const StaticDemoFrameSchema = z.object({
  sceneId: z.enum(STATIC_DEMO_FRAME_ORDER),
  story: z.object({
    step: z.number().int().min(1).max(4),
    label: z.string().min(1),
    title: z.string().min(1),
    caption: z.string().min(1),
    announcement: z.string().min(1),
  }).strict(),
  health: z.object({
    status: z.literal("ok"),
    mode: z.literal("static-replay"),
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
    inputCount: z.number().int().nonnegative(),
    reportFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    replayError: z.null(),
  }).strict(),
  report: MatchFlightReportSchema,
  resolution: PredictionResolutionProjectionSchema,
  lineage: z.object({
    initialSourceIdentity: IdentifierSchema,
    correctionSourceIdentity: IdentifierSchema.nullable(),
    correctionReceiptId: IdentifierSchema.nullable(),
    correctionReasonCodes: z.array(z.string().min(1)),
    sourceEdges: z.array(z.object({
      sourceIdentity: IdentifierSchema,
      outputId: IdentifierSchema,
    }).strict()),
    parentEdges: z.array(z.object({
      parentOutputId: IdentifierSchema,
      outputId: IdentifierSchema,
    }).strict()),
    externalOutputIds: z.array(IdentifierSchema),
    retractedExternalOutputIds: z.array(IdentifierSchema),
  }).strict(),
}).strict();

const StaticDemoSequenceBodyObjectSchema = z.object({
  formatVersion: z.literal("matchflight-static-demo/v2"),
  intervalMs: z.literal(4500),
  synthetic: z.literal(true),
  frameOrder: z.tuple([
    z.literal("AGENT_OBSERVED"),
    z.literal("AGENT_INFERRED"),
    z.literal("SOURCE_CORRECTED"),
    z.literal("MATCHFLIGHT_RETRACTED"),
  ]),
  fixture: z.object({
    href: z.literal("./fixtures/correction-goal.ndjson"),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
  report: z.object({
    href: z.literal("./artifacts/correction-report.json"),
    receiptHref: z.literal("./artifacts/correction-receipt.json"),
  }).strict(),
  authority: AuthorityBoundarySchema,
  frames: z.tuple([
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
  ]),
}).strict();

function validateFrameOrder(
  value: z.infer<typeof StaticDemoSequenceBodyObjectSchema>,
  context: z.RefinementCtx,
): void {
  value.frames.forEach((frame, index) => {
    if (frame.sceneId !== value.frameOrder[index]) {
      context.addIssue({
        code: "custom",
        path: ["frames", index, "sceneId"],
        message: "frame order does not match frameOrder",
      });
    }
  });
}

export const StaticDemoSequenceBodySchema =
  StaticDemoSequenceBodyObjectSchema.superRefine(validateFrameOrder);

export const StaticDemoSequenceSchema = StaticDemoSequenceBodyObjectSchema.extend({
  integrity: z.object({
    algorithm: z.literal("sha256"),
    canonicalization: z.literal("matchflight-canonical-json/v1"),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    authenticates: z.literal(false),
  }).strict(),
}).strict().superRefine(validateFrameOrder);

export type StaticDemoSequenceBody = z.infer<typeof StaticDemoSequenceBodySchema>;
export type StaticDemoSequence = z.infer<typeof StaticDemoSequenceSchema>;

export function sealStaticDemoSequence(
  input: StaticDemoSequenceBody,
): StaticDemoSequence {
  const body = StaticDemoSequenceBodySchema.parse(input);
  return StaticDemoSequenceSchema.parse({
    ...body,
    integrity: {
      algorithm: "sha256",
      canonicalization: "matchflight-canonical-json/v1",
      checksum: sha256Json(body),
      authenticates: false,
    },
  });
}

export function verifyStaticDemoSequence(input: unknown): {
  valid: boolean;
  expectedChecksum: string;
  actualChecksum: string;
} {
  const parsed = StaticDemoSequenceSchema.safeParse(input);
  if (!parsed.success) {
    const actualChecksum = typeof input === "object" && input !== null &&
      "integrity" in input && typeof input.integrity === "object" &&
      input.integrity !== null && "checksum" in input.integrity &&
      typeof input.integrity.checksum === "string"
      ? input.integrity.checksum
      : "";
    return { valid: false, expectedChecksum: "", actualChecksum };
  }
  const sequence = parsed.data;
  const { integrity, ...body } = sequence;
  const expectedChecksum = sha256Json(body);
  const nestedReportsValid = sequence.frames.every(
    (frame) => verifyReport(frame.report).valid,
  );
  return {
    valid: nestedReportsValid && expectedChecksum === integrity.checksum,
    expectedChecksum,
    actualChecksum: integrity.checksum,
  };
}
