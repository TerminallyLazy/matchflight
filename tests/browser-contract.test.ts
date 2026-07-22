import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256Json } from "../src/canonical.js";
import { verifyReport } from "../src/engine.js";
import {
  canonicalJson,
  validateDemoSequence,
  sha256Text,
} from "../public/contract.js";
import {
  REPORT_UNKNOWN_FIELD_CASES,
  type MutablePersistedReport,
} from "./report-unknown-field-cases.js";

type DemoSequence = Record<string, any>;

const committedSequence = JSON.parse(
  readFileSync(new URL("../public/demo-sequence.json", import.meta.url), "utf8"),
) as DemoSequence;

function cloneSequence(): DemoSequence {
  return structuredClone(committedSequence) as DemoSequence;
}

async function expectCode(
  sequence: DemoSequence,
  code:
    | "UNSUPPORTED_VERSION"
    | "FRAME_ORDER_INVALID"
    | "REQUIRED_FIELD_MISSING"
    | "IDENTIFIER_INVALID"
    | "AUTHORITY_BOUNDARY_INVALID"
    | "NESTED_REPORT_INVALID"
    | "CHECKSUM_MISMATCH",
): Promise<void> {
  await expect(validateDemoSequence(sequence)).rejects.toMatchObject({
    name: "DemoContractError",
    code,
  });
}

describe("browser demo contract", () => {
  it("accepts the committed v2 sequence without deriving or mutating it", async () => {
    const sequence = cloneSequence();
    const before = JSON.stringify(sequence);

    await expect(validateDemoSequence(sequence)).resolves.toBe(sequence);
    expect(JSON.stringify(sequence)).toBe(before);
  });

  it("matches Node canonical checksum semantics", async () => {
    const sequence = cloneSequence();
    const { integrity, ...body } = sequence;

    expect(await sha256Text(canonicalJson(body))).toBe(sha256Json(body));
    expect(await sha256Text(canonicalJson(body))).toBe(integrity.checksum);
    expect(canonicalJson({ z: undefined, b: [2, { y: true, a: null }], a: 1 }))
      .toBe('{"a":1,"b":[2,{"a":null,"y":true}]}');
    expect(canonicalJson(JSON.parse('{"__proto__":{"tainted":true},"safe":true}')))
      .toBe('{"__proto__":{"tainted":true},"safe":true}');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "rejects non-finite canonical numbers: %s",
    (value) => {
      expect(() => canonicalJson({ value })).toThrow(
        new TypeError("Canonical JSON cannot encode non-finite numbers"),
      );
    },
  );

  it("rejects unsupported sequence versions before the stale checksum", async () => {
    const sequence = cloneSequence();
    sequence.formatVersion = "matchflight-static-demo/v3";

    await expectCode(sequence, "UNSUPPORTED_VERSION");
  });

  it("rejects reordered, duplicated, or declared-out-of-order scenes", async () => {
    const reordered = cloneSequence();
    [reordered.frames[0], reordered.frames[1]] = [
      reordered.frames[1],
      reordered.frames[0],
    ];
    await expectCode(reordered, "FRAME_ORDER_INVALID");

    const duplicated = cloneSequence();
    duplicated.frames[1].sceneId = duplicated.frames[0].sceneId;
    await expectCode(duplicated, "FRAME_ORDER_INVALID");

    const declaredOutOfOrder = cloneSequence();
    declaredOutOfOrder.frameOrder.reverse();
    await expectCode(declaredOutOfOrder, "FRAME_ORDER_INVALID");
  });

  it("rejects missing required structure before the stale checksum", async () => {
    const sequence = cloneSequence();
    delete sequence.frames[0].story.title;

    await expectCode(sequence, "REQUIRED_FIELD_MISSING");
  });

  it.each([
    ["lineage source", (sequence: DemoSequence) => {
      sequence.frames[0].lineage.initialSourceIdentity = "";
    }],
    ["report output", (sequence: DemoSequence) => {
      sequence.frames[0].report.outputs[0].outputId = "";
    }],
    ["resolution market", (sequence: DemoSequence) => {
      sequence.frames[0].resolution.market.marketId = "   ";
    }],
  ])("rejects an invalid %s identifier before integrity checks", async (_label, tamper) => {
    const sequence = cloneSequence();
    tamper(sequence);

    await expectCode(sequence, "IDENTIFIER_INVALID");
  });

  it.each([
    ["sequence", (sequence: DemoSequence) => {
      sequence.authority.canSign = true;
    }],
    ["frame health", (sequence: DemoSequence) => {
      sequence.frames[0].health.financialAuthority = true;
    }],
    ["nested report", (sequence: DemoSequence) => {
      sequence.frames[0].report.financialAuthority = true;
    }],
    ["nested receipt", (sequence: DemoSequence) => {
      sequence.frames[0].report.receipts[0].scope = "trade_execution";
    }],
    ["resolution", (sequence: DemoSequence) => {
      sequence.frames[0].resolution.authority.canSettle = true;
    }],
    ["integrity authenticity", (sequence: DemoSequence) => {
      sequence.integrity.authenticates = true;
    }],
  ])("rejects a violated %s authority boundary", async (_label, tamper) => {
    const sequence = cloneSequence();
    tamper(sequence);

    await expectCode(sequence, "AUTHORITY_BOUNDARY_INVALID");
  });

  it("rejects nested report tampering before the outer checksum", async () => {
    const sequence = cloneSequence();
    sequence.frames[1].report.counts.accepted = 999;

    await expectCode(sequence, "NESTED_REPORT_INVALID");
  });

  it.each(REPORT_UNKNOWN_FIELD_CASES)(
    "keeps Node and browser rejection aligned for an unbound $label field",
    async ({ inject }) => {
      const sequence = cloneSequence();
      const report = sequence.frames[1].report as MutablePersistedReport;
      inject(report);

      await expectCode(sequence, "REQUIRED_FIELD_MISSING");
      expect(() => verifyReport(report)).toThrow();
    },
  );

  it("rejects report fingerprint disagreement across report, health, and resolution", async () => {
    const healthMismatch = cloneSequence();
    healthMismatch.frames[0].health.reportFingerprint = "0".repeat(64);
    await expectCode(healthMismatch, "NESTED_REPORT_INVALID");

    const resolutionMismatch = cloneSequence();
    resolutionMismatch.frames[0].resolution.evidence.reportFingerprint =
      "0".repeat(64);
    await expectCode(resolutionMismatch, "NESTED_REPORT_INVALID");
  });

  it("rejects an outer semantic checksum mismatch", async () => {
    const sequence = cloneSequence();
    sequence.integrity.checksum = "0".repeat(64);

    await expectCode(sequence, "CHECKSUM_MISMATCH");
  });
});
