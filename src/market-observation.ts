import { z } from "zod";
import { sha256Json } from "./canonical.js";
import {
  ExternalOutputRegistrationSchema,
  type AgentOutput,
} from "./contracts.js";
import { findTransitiveDependentOutputs } from "./retraction.js";

export const MarketSnapshotSchema = z
  .object({
    formatVersion: z.literal("market-snapshot/v1"),
    acquisition: z.enum(["public-rest", "synthetic-fixture"]),
    coverage: z.literal("point-in-time"),
    provider: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    marketId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/),
    observedAt: z.string().datetime(),
    upstreamUpdatedAt: z.string().datetime().optional(),
    semantic: z
      .record(z.string(), z.json())
      .refine((semantic) => Object.keys(semantic).length > 0, {
        message: "semantic observation must contain at least one field",
      }),
    volatile: z.record(z.string(), z.json()).optional(),
  })
  .strict();

export type MarketSnapshot = z.infer<typeof MarketSnapshotSchema>;

function compareUpstreamTimes(
  current: string | undefined,
  incoming: string | undefined,
): -1 | 0 | 1 | undefined {
  if (!current || !incoming) return undefined;
  const difference = Date.parse(incoming) - Date.parse(current);
  return difference === 0 ? 0 : difference < 0 ? -1 : 1;
}

/**
 * Tracks normalized point-in-time market metadata without performing I/O,
 * placing orders, signing, using wallets, settling, or moving funds.
 * This state is deliberately separate from MatchFlightReportSchema so the
 * existing matchflight-report/v1 wire contract remains unchanged.
 */
export class MarketSnapshotTracker {
  readonly #currentRevisions = new Map<string, {
    acquisition: "public-rest" | "synthetic-fixture";
    contentDigest: string;
    coverage: "point-in-time";
    lineageKey: string;
    marketId: string;
    observedAt: string;
    provider: string;
    semanticDigest: string;
    sourceIdentity: string;
    upstreamUpdatedAt?: string;
  }>();
  readonly #sourceStates = new Map<string, "current" | "superseded">();
  readonly #outputs = new Map<string, AgentOutput>();

  ingest(input: unknown): MarketSnapshotReceipt {
    const snapshot = MarketSnapshotSchema.parse(input);
    const lineageKey = `market:${snapshot.provider}:${snapshot.marketId}`;
    const semanticDigest = sha256Json({
      formatVersion: snapshot.formatVersion,
      provider: snapshot.provider,
      marketId: snapshot.marketId,
      semantic: snapshot.semantic,
    });
    const contentDigest = sha256Json({
      formatVersion: snapshot.formatVersion,
      provider: snapshot.provider,
      marketId: snapshot.marketId,
      semantic: snapshot.semantic,
      volatile: snapshot.volatile ?? null,
    });
    const revisionDigest = sha256Json({
      lineageKey,
      semanticDigest,
      acquisition: snapshot.acquisition,
      orderingBasis: snapshot.upstreamUpdatedAt ? "upstream" : "observed",
      revisionTime: new Date(
        snapshot.upstreamUpdatedAt ?? snapshot.observedAt,
      ).toISOString(),
    });
    const revision = {
      acquisition: snapshot.acquisition,
      contentDigest,
      coverage: snapshot.coverage,
      lineageKey,
      marketId: snapshot.marketId,
      observedAt: snapshot.observedAt,
      provider: snapshot.provider,
      semanticDigest,
      sourceIdentity: `${lineageKey}:revision:${revisionDigest}`,
      ...(snapshot.upstreamUpdatedAt
        ? { upstreamUpdatedAt: snapshot.upstreamUpdatedAt }
        : {}),
    };
    const current = this.#currentRevisions.get(lineageKey);
    const upstreamOrder = compareUpstreamTimes(
      current?.upstreamUpdatedAt,
      revision.upstreamUpdatedAt,
    );
    if (upstreamOrder === -1) {
      return this.#createReceipt({
        decision: "QUARANTINE",
        reasonCodes: ["MARKET_SNAPSHOT_STALE"],
        retractedOutputIds: [],
        ...revision,
      });
    }
    if (current?.semanticDigest === revision.semanticDigest) {
      const refreshedRevision = {
        ...revision,
        sourceIdentity: current.sourceIdentity,
        ...(!revision.upstreamUpdatedAt && current.upstreamUpdatedAt
          ? { upstreamUpdatedAt: current.upstreamUpdatedAt }
          : {}),
      };
      this.#currentRevisions.set(lineageKey, refreshedRevision);
      return this.#createReceipt({
        decision: "NO_CHANGE",
        reasonCodes: [
          current.contentDigest === contentDigest
            ? "MARKET_SNAPSHOT_IDEMPOTENT"
            : "MARKET_VOLATILE_REFRESH",
        ],
        retractedOutputIds: [],
        ...refreshedRevision,
      });
    }
    if (current && (!current.upstreamUpdatedAt || !revision.upstreamUpdatedAt)) {
      return this.#createReceipt({
        decision: "QUARANTINE",
        reasonCodes: ["MARKET_SNAPSHOT_ORDER_UNKNOWN"],
        retractedOutputIds: [],
        ...revision,
      });
    }
    if (upstreamOrder === 0) {
      return this.#createReceipt({
        decision: "QUARANTINE",
        reasonCodes: ["MARKET_SNAPSHOT_CONFLICT"],
        retractedOutputIds: [],
        ...revision,
      });
    }
    if (current && upstreamOrder === 1) {
      const dependentOutputs = findTransitiveDependentOutputs(
        this.#outputs.values(),
        current.sourceIdentity,
      );
      this.#currentRevisions.set(lineageKey, revision);
      this.#sourceStates.set(current.sourceIdentity, "superseded");
      this.#sourceStates.set(revision.sourceIdentity, "current");
      const body = {
        decision: "RETRACT_DEPENDENTS",
        reasonCodes: ["MARKET_SEMANTIC_SUPERSEDED"],
        retractedOutputIds: dependentOutputs.map((output) => output.outputId),
        supersedesSourceIdentity: current.sourceIdentity,
        ...revision,
      } satisfies Omit<
        MarketSnapshotReceipt,
        "receiptId" | "scope" | "financialAuthority"
      >;
      const receipt = this.#createReceipt(body);
      for (const output of dependentOutputs) {
        this.#outputs.set(output.outputId, {
          ...output,
          status: "retracted",
          retractedByReceiptId: receipt.receiptId,
        });
      }
      return receipt;
    }
    this.#currentRevisions.set(lineageKey, revision);
    this.#sourceStates.set(revision.sourceIdentity, "current");
    return this.#createReceipt({
      decision: "ACCEPT_AS_PROVISIONAL",
      reasonCodes: [
        "MARKET_SNAPSHOT_ACCEPTED",
        ...(!revision.upstreamUpdatedAt ? ["UPSTREAM_TIMESTAMP_MISSING"] : []),
      ],
      retractedOutputIds: [],
      ...revision,
    });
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
      throw new Error(`unavailable market dependencies: ${unavailableDependencies.join(", ")}`);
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

  state(): {
    currentRevisions: Array<{ sourceIdentity: string }>;
    outputs: AgentOutput[];
  } {
    return {
      currentRevisions: [...this.#currentRevisions.values()].map(({ sourceIdentity }) => ({
        sourceIdentity,
      })),
      outputs: [...this.#outputs.values()],
    };
  }

  #createReceipt(
    draft: Omit<
      MarketSnapshotReceipt,
      "receiptId" | "scope" | "financialAuthority"
    >,
  ): MarketSnapshotReceipt {
    const body = {
      scope: "data_use_only" as const,
      financialAuthority: false as const,
      ...draft,
    };
    return {
      receiptId: sha256Json(body),
      ...body,
    };
  }
}

/**
 * Deterministic data-use receipt. receiptId is an unkeyed reproducibility
 * digest, not a signature, trusted timestamp, settlement, or payment proof.
 */
export interface MarketSnapshotReceipt {
  acquisition: "public-rest" | "synthetic-fixture";
  coverage: "point-in-time";
  decision:
    | "ACCEPT_AS_PROVISIONAL"
    | "NO_CHANGE"
    | "QUARANTINE"
    | "RETRACT_DEPENDENTS";
  reasonCodes: string[];
  scope: "data_use_only";
  financialAuthority: false;
  lineageKey: string;
  marketId: string;
  observedAt: string;
  provider: string;
  semanticDigest: string;
  sourceIdentity: string;
  receiptId: string;
  contentDigest: string;
  retractedOutputIds: string[];
  supersedesSourceIdentity?: string;
  upstreamUpdatedAt?: string;
}
