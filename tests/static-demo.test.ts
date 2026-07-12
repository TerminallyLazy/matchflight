import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  buildStaticDemoSequence,
  verifyStaticDemoSequence,
} from "../src/index.js";
import { parseNdjson } from "../src/storage.js";

function correctionFixture(): unknown[] {
  return parseNdjson(
    readFileSync(
      new URL("../fixtures/correction-goal.ndjson", import.meta.url),
      "utf8",
    ),
  );
}

describe("buildStaticDemoSequence", () => {
  it("builds the deterministic four-scene public evidence sequence", () => {
    const inputs = correctionFixture();
    const sequence = buildStaticDemoSequence(inputs);

    expect(sequence).toEqual(buildStaticDemoSequence(inputs));
    expect(sequence.formatVersion).toBe("matchflight-static-demo/v2");
    expect(sequence.intervalMs).toBe(4_500);
    expect(sequence.synthetic).toBe(true);
    expect(sequence.frameOrder).toEqual([
      "AGENT_OBSERVED",
      "AGENT_INFERRED",
      "SOURCE_CORRECTED",
      "MATCHFLIGHT_RETRACTED",
    ]);
    expect(sequence.frames.map((frame) => frame.sceneId)).toEqual(sequence.frameOrder);
    expect(sequence.frames.map((frame) => frame.report.inputCount)).toEqual([2, 5, 6, 6]);
    expect(sequence.frames[1].lineage.externalOutputIds).toEqual([
      "agent-a.goal-alert",
      "agent-b.market-note",
      "agent-c.rollup",
    ]);
    expect(sequence.frames[1].lineage.retractedExternalOutputIds).toEqual([]);
    expect(sequence.frames[3].lineage.retractedExternalOutputIds).toEqual([
      "agent-a.goal-alert",
      "agent-b.market-note",
      "agent-c.rollup",
    ]);
    expect(sequence.frames[2].report.reportFingerprint).toBe(
      sequence.frames[3].report.reportFingerprint,
    );
    expect(sequence.frames[2].lineage.correctionReasonCodes).toEqual([
      "AMEND_TARGET_FOUND",
    ]);
    expect(sequence.frames.map((frame) => frame.story)).toEqual([
      {
        step: 1,
        label: "Agent observed",
        title: "A revision-specific source event enters persistent state.",
        caption: "Synthetic TxLINE-shaped evidence supports an apparent goal observation.",
        announcement: "Scene 1 of 4. Agent observed provisional source evidence.",
      },
      {
        step: 2,
        label: "Agent inferred",
        title: "Three agent conclusions now depend on that evidence.",
        caption: "Two direct outputs and one transitive rollup remain provisional and inspectable.",
        announcement: "Scene 2 of 4. Three dependent agent outputs are active.",
      },
      {
        step: 3,
        label: "Source corrected",
        title: "The source amends the apparent goal without rewriting history.",
        caption: "The correction names the superseded revision and emits AMEND_TARGET_FOUND.",
        announcement: "Scene 3 of 4. The source corrected the provisional goal evidence.",
      },
      {
        step: 4,
        label: "MatchFlight retracted",
        title: "Every direct and transitive conclusion is withdrawn.",
        caption: "The invalidation lineage survives; the dependent conclusions do not.",
        announcement: "Scene 4 of 4. Three dependent agent outputs were retracted.",
      },
    ]);
    expect(sequence.authority).toEqual({
      scope: "data_use_only",
      financialAuthority: false,
      canTrade: false,
      canSign: false,
      canSettle: false,
      canVerifySettlement: false,
    });
    expect(sequence.integrity).toMatchObject({
      algorithm: "sha256",
      canonicalization: "matchflight-canonical-json/v1",
      authenticates: false,
    });
    expect(verifyStaticDemoSequence(sequence)).toMatchObject({ valid: true });

    for (const frame of sequence.frames) {
      expect(frame.health).toEqual({
        status: "ok",
        mode: "static-replay",
        scope: "data_use_only",
        financialAuthority: false,
        inputCount: frame.report.inputCount,
        reportFingerprint: frame.report.reportFingerprint,
        replayError: null,
      });
      expect(frame.report.financialAuthority).toBe(false);
      expect(
        frame.report.receipts.every(
          (receipt) => receipt.financialAuthority === false,
        ),
      ).toBe(true);
      expect(frame.resolution.authority).toEqual(sequence.authority);
    }
  });
});
