import { z } from "zod";
import { sha256Json, sha256Text } from "./canonical.js";
import {
  ExternalOutputRegistrationSchema,
  type AgentOutput,
} from "./contracts.js";
import { findTransitiveDependentOutputs } from "./retraction.js";

export const EvidenceRevisionSchema = z
  .object({
    formatVersion: z.literal("evidence-revision/v1"),
    sourceKey: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[a-zA-Z0-9._:-]+$/),
    revision: z.number().int().positive(),
    sourceText: z.string().trim().min(1).max(10_000),
  })
  .strict();

export type EvidenceRevision = z.infer<typeof EvidenceRevisionSchema>;

export interface EvidenceRevisionReceipt {
  receiptId: string;
  decision: "ACCEPT" | "NO_CHANGE" | "QUARANTINE" | "RETRACT_DEPENDENTS";
  reasonCodes: string[];
  lineageKey: string;
  revision: number;
  semanticDigest: string;
  sourceIdentity: string;
  retractedOutputIds: string[];
  supersedesSourceIdentity?: string;
  scope: "data_use_only";
  financialAuthority: false;
}

interface RevisionState {
  lineageKey: string;
  revision: number;
  semanticDigest: string;
  sourceIdentity: string;
}

function normalizeEvidenceText(value: string): string {
  return value.normalize("NFC").replace(/\r\n?/g, "\n").trim();
}

/**
 * Generic, in-memory source-revision tracker. It stores only revision metadata
 * and SHA-256 digests; source text is never retained after ingest returns.
 */
export class EvidenceRevisionTracker {
  readonly #current = new Map<string, RevisionState>();
  readonly #sourceStates = new Map<string, "current" | "superseded">();
  readonly #outputs = new Map<string, AgentOutput>();

  ingest(input: unknown): EvidenceRevisionReceipt {
    const revision = EvidenceRevisionSchema.parse(input);
    const lineageKey = `evidence:${revision.sourceKey}`;
    const semanticDigest = sha256Text(normalizeEvidenceText(revision.sourceText));
    const sourceIdentity = `${lineageKey}:revision:${revision.revision}:${semanticDigest}`;
    const candidate: RevisionState = {
      lineageKey,
      revision: revision.revision,
      semanticDigest,
      sourceIdentity,
    };
    const current = this.#current.get(lineageKey);

    if (!current) {
      if (revision.revision !== 1) {
        return this.#receipt({
          decision: "QUARANTINE",
          reasonCodes: ["EVIDENCE_REVISION_GAP"],
          retractedOutputIds: [],
          ...candidate,
        });
      }
      this.#current.set(lineageKey, candidate);
      this.#sourceStates.set(sourceIdentity, "current");
      return this.#receipt({
        decision: "ACCEPT",
        reasonCodes: ["EVIDENCE_ACCEPTED"],
        retractedOutputIds: [],
        ...candidate,
      });
    }

    if (revision.revision < current.revision) {
      return this.#receipt({
        decision: "QUARANTINE",
        reasonCodes: ["EVIDENCE_REVISION_STALE"],
        retractedOutputIds: [],
        ...candidate,
      });
    }
    if (revision.revision === current.revision) {
      return this.#receipt({
        decision: semanticDigest === current.semanticDigest ? "NO_CHANGE" : "QUARANTINE",
        reasonCodes: [
          semanticDigest === current.semanticDigest
            ? "EVIDENCE_IDEMPOTENT"
            : "EVIDENCE_REVISION_CONFLICT",
        ],
        retractedOutputIds: [],
        ...(semanticDigest === current.semanticDigest ? current : candidate),
      });
    }
    if (revision.revision > current.revision + 1) {
      return this.#receipt({
        decision: "QUARANTINE",
        reasonCodes: ["EVIDENCE_REVISION_GAP"],
        retractedOutputIds: [],
        ...candidate,
      });
    }
    if (semanticDigest === current.semanticDigest) {
      const refreshed = { ...current, revision: revision.revision };
      this.#current.set(lineageKey, refreshed);
      return this.#receipt({
        decision: "NO_CHANGE",
        reasonCodes: ["EVIDENCE_REVISION_UNCHANGED"],
        retractedOutputIds: [],
        ...refreshed,
      });
    }

    const dependentOutputs = findTransitiveDependentOutputs(
      this.#outputs.values(),
      current.sourceIdentity,
    );
    this.#current.set(lineageKey, candidate);
    this.#sourceStates.set(current.sourceIdentity, "superseded");
    this.#sourceStates.set(sourceIdentity, "current");
    const receipt = this.#receipt({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["SOURCE_SEMANTIC_SUPERSEDED"],
      retractedOutputIds: dependentOutputs.map(({ outputId }) => outputId),
      supersedesSourceIdentity: current.sourceIdentity,
      ...candidate,
    });
    for (const output of dependentOutputs) {
      this.#outputs.set(output.outputId, {
        ...output,
        status: "retracted",
        retractedByReceiptId: receipt.receiptId,
      });
    }
    return receipt;
  }

  registerOutput(input: unknown): AgentOutput {
    const registration = ExternalOutputRegistrationSchema.parse(input);
    if (this.#outputs.has(registration.outputId)) {
      throw new Error(`output ${registration.outputId} is already registered`);
    }
    const unavailableDependencies = registration.dependencies.filter(
      (identity) => this.#sourceStates.get(identity) !== "current",
    );
    if (unavailableDependencies.length > 0) {
      throw new Error(`unavailable evidence dependencies: ${unavailableDependencies.join(", ")}`);
    }
    const unavailableParents = registration.parentOutputIds.filter(
      (outputId) => this.#outputs.get(outputId)?.status !== "active",
    );
    if (unavailableParents.length > 0) {
      throw new Error(`unavailable parent outputs: ${unavailableParents.join(", ")}`);
    }
    const output: AgentOutput = {
      ...registration,
      origin: "external-agent",
      status: "active",
    };
    this.#outputs.set(output.outputId, output);
    return output;
  }

  state(): { currentRevisions: RevisionState[]; outputs: AgentOutput[] } {
    return {
      currentRevisions: [...this.#current.values()],
      outputs: [...this.#outputs.values()],
    };
  }

  #receipt(
    draft: Omit<EvidenceRevisionReceipt, "receiptId" | "scope" | "financialAuthority">,
  ): EvidenceRevisionReceipt {
    const body = {
      scope: "data_use_only" as const,
      financialAuthority: false as const,
      ...draft,
    };
    return { receiptId: sha256Json(body), ...body };
  }
}
