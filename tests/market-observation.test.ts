import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MarketSnapshotTracker } from "../src/index.js";

function fixture(name: string): unknown {
  return JSON.parse(
    readFileSync(new URL(`../fixtures/markets/${name}`, import.meta.url), "utf8"),
  ) as unknown;
}

describe("MarketSnapshotTracker", () => {
  it("computes the canonical semantic digest", () => {
    const receipt = new MarketSnapshotTracker().ingest(fixture("kalshi-open.json"));

    expect(receipt.semanticDigest).toBe(
      "fa06671e5e00dfab49309aea37409a3e51d528003a6fc04f3edaec4af26f3127",
    );
  });

  it("retains point-in-time observation provenance", () => {
    const receipt = new MarketSnapshotTracker().ingest(fixture("kalshi-open.json"));

    expect(receipt).toMatchObject({
      provider: "kalshi",
      marketId: "KXSOCCER-TEST",
      acquisition: "synthetic-fixture",
      coverage: "point-in-time",
      observedAt: "2026-07-10T20:00:00.000Z",
      upstreamUpdatedAt: "2026-07-10T19:59:00.000Z",
    });
  });

  it("namespaces market lineage by provider", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;
    const sameMarketFromAnotherProvider = { ...input, provider: "polymarket" };
    const tracker = new MarketSnapshotTracker();

    const kalshi = tracker.ingest(input);
    const polymarket = tracker.ingest(sameMarketFromAnotherProvider);

    expect([kalshi.lineageKey, polymarket.lineageKey]).toEqual([
      "market:kalshi:KXSOCCER-TEST",
      "market:polymarket:KXSOCCER-TEST",
    ]);
    expect(kalshi.sourceIdentity).not.toBe(polymarket.sourceIdentity);
  });

  it("rejects ambiguous lineage components", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;

    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      provider: "kalshi:shadow",
    })).toThrow();
    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      marketId: "KXSOCCER:TEST",
    })).toThrow();
  });

  it("rejects an observation that claims complete stream coverage", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;

    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      coverage: "complete-stream",
    })).toThrow();
  });

  it("rejects non-JSON semantic values before hashing", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;

    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      semantic: { question: undefined },
    })).toThrow();
  });

  it("rejects an empty semantic observation", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;

    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      semantic: {},
    })).toThrow();
  });

  it("rejects unmodeled execution fields", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;

    expect(() => new MarketSnapshotTracker().ingest({
      ...input,
      order: { side: "BUY", amount: "1" },
    })).toThrow();
  });

  it("treats an identical refresh as idempotent", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;
    const refresh = {
      ...input,
      observedAt: "2026-07-10T20:01:00.000Z",
    };
    const tracker = new MarketSnapshotTracker();
    const first = tracker.ingest(input);

    const second = tracker.ingest(refresh);

    expect(second).toMatchObject({
      decision: "NO_CHANGE",
      reasonCodes: ["MARKET_SNAPSHOT_IDEMPOTENT"],
      sourceIdentity: first.sourceIdentity,
    });
    expect(tracker.state().currentRevisions).toHaveLength(1);
  });

  it("does not supersede semantic evidence for a price-only refresh", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;
    const priceRefresh = {
      ...input,
      observedAt: "2026-07-10T20:02:00.000Z",
      volatile: { yesBid: "0.48", yesAsk: "0.50", volume: "125.00" },
    };
    const tracker = new MarketSnapshotTracker();
    const first = tracker.ingest(input);

    const second = tracker.ingest(priceRefresh);

    expect(second).toMatchObject({
      decision: "NO_CHANGE",
      reasonCodes: ["MARKET_VOLATILE_REFRESH"],
      sourceIdentity: first.sourceIdentity,
    });
    expect(tracker.state().currentRevisions).toHaveLength(1);
  });

  it("supersedes an older semantic revision in upstream timestamp order", () => {
    const tracker = new MarketSnapshotTracker();
    const first = tracker.ingest(fixture("kalshi-open.json"));

    const second = tracker.ingest(fixture("kalshi-disputed.json"));

    expect(second).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["MARKET_SEMANTIC_SUPERSEDED"],
      supersedesSourceIdentity: first.sourceIdentity,
      retractedOutputIds: [],
    });
    expect(tracker.state().currentRevisions).toEqual([
      { sourceIdentity: second.sourceIdentity },
    ]);
  });

  it("assigns a new revision identity when semantics revert A to B to A", () => {
    const initial = fixture("kalshi-open.json") as Record<string, unknown>;
    const tracker = new MarketSnapshotTracker();
    const firstA = tracker.ingest(initial);
    const revisionB = tracker.ingest(fixture("kalshi-disputed.json"));
    const revertedA = tracker.ingest({
      ...initial,
      observedAt: "2026-07-10T20:10:00.000Z",
      upstreamUpdatedAt: "2026-07-10T20:09:00.000Z",
    });

    expect(revertedA).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      supersedesSourceIdentity: revisionB.sourceIdentity,
    });
    expect(revertedA.semanticDigest).toBe(firstA.semanticDigest);
    expect(revertedA.sourceIdentity).not.toBe(firstA.sourceIdentity);
    expect(() => tracker.registerOutput({
      outputId: "agent.old-a-cache",
      kind: "analysis",
      summary: "This output incorrectly depends on the original A revision.",
      createdAt: "2026-07-10T20:10:10.000Z",
      dependencies: [firstA.sourceIdentity],
      parentOutputIds: [],
    })).toThrow(/unavailable market dependencies/i);
  });

  it("quarantines a stale semantic snapshot", () => {
    const tracker = new MarketSnapshotTracker();
    const current = tracker.ingest(fixture("kalshi-disputed.json"));

    const stale = tracker.ingest(fixture("kalshi-open.json"));

    expect(stale).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["MARKET_SNAPSHOT_STALE"],
      retractedOutputIds: [],
    });
    expect(tracker.state().currentRevisions).toEqual([
      { sourceIdentity: current.sourceIdentity },
    ]);
  });

  it("quarantines a stale refresh even when its semantics are unchanged", () => {
    const initial = fixture("kalshi-open.json") as Record<string, unknown>;
    const staleRefresh = {
      ...initial,
      observedAt: "2026-07-10T20:03:00.000Z",
      upstreamUpdatedAt: "2026-07-10T19:58:00.000Z",
    };
    const tracker = new MarketSnapshotTracker();
    tracker.ingest(initial);

    const receipt = tracker.ingest(staleRefresh);

    expect(receipt).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["MARKET_SNAPSHOT_STALE"],
    });
  });

  it("quarantines conflicting semantics at the same upstream timestamp", () => {
    const initial = fixture("kalshi-open.json") as Record<string, unknown>;
    const disputed = fixture("kalshi-disputed.json") as Record<string, unknown>;
    const conflict = {
      ...disputed,
      upstreamUpdatedAt: initial.upstreamUpdatedAt,
    };
    const tracker = new MarketSnapshotTracker();
    const current = tracker.ingest(initial);

    const receipt = tracker.ingest(conflict);

    expect(receipt).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["MARKET_SNAPSHOT_CONFLICT"],
      retractedOutputIds: [],
    });
    expect(tracker.state().currentRevisions).toEqual([
      { sourceIdentity: current.sourceIdentity },
    ]);
  });

  it("compares equivalent upstream timestamps by instant", () => {
    const initial = fixture("kalshi-open.json") as Record<string, unknown>;
    const disputed = fixture("kalshi-disputed.json") as Record<string, unknown>;
    const conflict = {
      ...disputed,
      upstreamUpdatedAt: "2026-07-10T19:59:00Z",
    };
    const tracker = new MarketSnapshotTracker();
    tracker.ingest(initial);

    const receipt = tracker.ingest(conflict);

    expect(receipt).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["MARKET_SNAPSHOT_CONFLICT"],
    });
  });

  it("marks a first snapshot without an upstream timestamp as provisional", () => {
    const receipt = new MarketSnapshotTracker().ingest(
      fixture("polymarket-missing-timestamp.json"),
    );

    expect(receipt).toMatchObject({
      decision: "ACCEPT_AS_PROVISIONAL",
      reasonCodes: ["MARKET_SNAPSHOT_ACCEPTED", "UPSTREAM_TIMESTAMP_MISSING"],
    });
    expect(receipt).not.toHaveProperty("upstreamUpdatedAt");
  });

  it("preserves a known ordering cursor across a timestamp-less refresh", () => {
    const initial = fixture("kalshi-open.json") as Record<string, unknown>;
    const {
      upstreamUpdatedAt: _upstreamUpdatedAt,
      ...withoutUpstreamTimestamp
    } = initial;
    const disputed = {
      ...(fixture("kalshi-disputed.json") as Record<string, unknown>),
      upstreamUpdatedAt: "2026-07-10T20:00:00.000Z",
    };
    const tracker = new MarketSnapshotTracker();
    tracker.ingest(initial);
    tracker.ingest({
      ...withoutUpstreamTimestamp,
      observedAt: "2026-07-10T20:01:00.000Z",
    });

    const receipt = tracker.ingest(disputed);

    expect(receipt).toMatchObject({
      decision: "RETRACT_DEPENDENTS",
      reasonCodes: ["MARKET_SEMANTIC_SUPERSEDED"],
    });
  });

  it("does not supersede semantics when upstream ordering is unknown", () => {
    const initial = fixture("polymarket-missing-timestamp.json") as Record<string, unknown>;
    const changed = {
      ...initial,
      observedAt: "2026-07-10T20:11:00.000Z",
      semantic: {
        ...(initial.semantic as Record<string, unknown>),
        lifecycleStatus: "closed",
      },
    };
    const tracker = new MarketSnapshotTracker();
    const current = tracker.ingest(initial);

    const receipt = tracker.ingest(changed);

    expect(receipt).toMatchObject({
      decision: "QUARANTINE",
      reasonCodes: ["MARKET_SNAPSHOT_ORDER_UNKNOWN"],
      retractedOutputIds: [],
    });
    expect(tracker.state().currentRevisions).toEqual([
      { sourceIdentity: current.sourceIdentity },
    ]);
  });

  it("retracts direct and transitive outputs after semantic supersession", () => {
    const tracker = new MarketSnapshotTracker();
    const first = tracker.ingest(fixture("kalshi-open.json"));
    tracker.registerOutput({
      outputId: "agent-a.market-alert",
      kind: "notification",
      summary: "Agent A published the observed market state.",
      createdAt: "2026-07-10T20:00:10.000Z",
      dependencies: [first.sourceIdentity],
      parentOutputIds: [],
    });
    tracker.registerOutput({
      outputId: "agent-b.market-note",
      kind: "analysis",
      summary: "Agent B analyzed the observed market state.",
      createdAt: "2026-07-10T20:00:20.000Z",
      dependencies: [first.sourceIdentity],
      parentOutputIds: [],
    });
    tracker.registerOutput({
      outputId: "agent-c.market-rollup",
      kind: "digest",
      summary: "Agent C summarized both downstream outputs.",
      createdAt: "2026-07-10T20:00:30.000Z",
      dependencies: [],
      parentOutputIds: ["agent-a.market-alert", "agent-b.market-note"],
    });

    const correction = tracker.ingest(fixture("kalshi-disputed.json"));

    expect(correction.retractedOutputIds).toEqual([
      "agent-a.market-alert",
      "agent-b.market-note",
      "agent-c.market-rollup",
    ]);
    expect(tracker.state().outputs).toEqual(expect.arrayContaining([
      expect.objectContaining({
        outputId: "agent-a.market-alert",
        status: "retracted",
        retractedByReceiptId: correction.receiptId,
      }),
      expect.objectContaining({
        outputId: "agent-b.market-note",
        status: "retracted",
        retractedByReceiptId: correction.receiptId,
      }),
      expect.objectContaining({
        outputId: "agent-c.market-rollup",
        status: "retracted",
        retractedByReceiptId: correction.receiptId,
      }),
    ]));
  });

  it("scopes every receipt to data use without financial authority", () => {
    const input = fixture("kalshi-open.json") as Record<string, unknown>;
    const tracker = new MarketSnapshotTracker();
    const accepted = tracker.ingest(input);
    const noChange = tracker.ingest({
      ...input,
      observedAt: "2026-07-10T20:01:00.000Z",
    });
    const quarantined = tracker.ingest({
      ...input,
      observedAt: "2026-07-10T20:02:00.000Z",
      upstreamUpdatedAt: "2026-07-10T19:58:00.000Z",
    });
    const retracted = tracker.ingest(fixture("kalshi-disputed.json"));

    for (const receipt of [accepted, noChange, quarantined, retracted]) {
      expect(receipt).toMatchObject({
        scope: "data_use_only",
        financialAuthority: false,
      });
      expect(receipt.receiptId).toMatch(/^[a-f0-9]{64}$/);
    }
  });
});
