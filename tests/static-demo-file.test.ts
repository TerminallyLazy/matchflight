import { readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { sha256Text } from "../src/canonical.js";
import { writeStaticDemoBundle } from "../src/static-demo.js";

const generatedPaths = [
  "demo-sequence.json",
  "demo-sequence.json.sha256",
  "fixtures/correction-goal.ndjson",
  "artifacts/correction-report.json",
  "artifacts/correction-receipt.json",
] as const;

const temporaryPaths: string[] = [];

function multiCorrectionFixture(): unknown[] {
  const event = (
    seq: number,
    id: number,
    ts: number,
    action: string,
    dataSoccer?: Record<string, unknown>,
  ) => ({
    source: "synthetic",
    event: {
      fixtureId: 2_607_002,
      gameState: "H2",
      startTime: 1_783_702_800_000,
      isTeam: true,
      fixtureGroupId: 6_001,
      competitionId: 72,
      countryId: 0,
      sportId: 1,
      participant1IsHome: true,
      participant2Id: 1_002,
      participant1Id: 1_001,
      action,
      id,
      ts,
      connectionId: 2,
      seq,
      ...(dataSoccer === undefined
        ? {}
        : { confirmed: true, participant: 1_001, dataSoccer }),
    },
    proof: {
      status: "shape-valid",
      network: "synthetic",
      method: "synthetic-proof-shape",
    },
  });
  const goal = (seq: number, id: number, ts: number, minute: number) =>
    event(seq, id, ts, "goal", {
      Participant: 1_001,
      Minutes: minute,
      GoalType: "Regular",
    });
  const correction = (seq: number, id: number, ts: number, minute: number) =>
    event(seq, id, ts, "Action Amend", {
      Participant: 1_001,
      Previous: { Action: "goal", Participant: 1_001, Minutes: minute },
      New: { Action: "comment", Participant: 1_001, Minutes: minute },
    });
  const sourceIdentity = "2607002:2:102";

  return [
    event(100, 10, 1_783_706_400_000, "match_status"),
    goal(101, 11, 1_783_706_460_000, 64),
    goal(102, 12, 1_783_706_520_000, 65),
    correction(103, 13, 1_783_706_580_000, 64),
    {
      registerOutput: {
        outputId: "agent-a.goal-alert",
        kind: "notification",
        summary: "Agent A published a goal alert to its subscribers.",
        createdAt: "2026-07-10T18:03:10.000Z",
        dependencies: [sourceIdentity],
        parentOutputIds: [],
      },
    },
    {
      registerOutput: {
        outputId: "agent-b.market-note",
        kind: "analysis",
        summary: "Agent B added the observed goal to a market-analysis note.",
        createdAt: "2026-07-10T18:03:20.000Z",
        dependencies: [sourceIdentity],
        parentOutputIds: [],
      },
    },
    {
      registerOutput: {
        outputId: "agent-c.rollup",
        kind: "digest",
        summary: "Agent C summarized the two downstream agent outputs.",
        createdAt: "2026-07-10T18:03:30.000Z",
        dependencies: [],
        parentOutputIds: ["agent-a.goal-alert", "agent-b.market-note"],
      },
    },
    correction(104, 14, 1_783_706_640_000, 65),
  ];
}

afterEach(async () => {
  await Promise.all(
    temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe("writeStaticDemoBundle", () => {
  it("writes a byte-identical public bundle from the committed fixture", async () => {
    const outputA = join(tmpdir(), `matchflight-static-a-${crypto.randomUUID()}`);
    const outputB = join(tmpdir(), `matchflight-static-b-${crypto.randomUUID()}`);
    temporaryPaths.push(outputA, outputB);
    const inputPath = fileURLToPath(
      new URL("../fixtures/correction-goal.ndjson", import.meta.url),
    );
    const publicPath = fileURLToPath(new URL("../public/", import.meta.url));

    await writeStaticDemoBundle(inputPath, outputA);
    await writeStaticDemoBundle(inputPath, outputB);

    for (const generatedPath of generatedPaths) {
      const [contentsA, contentsB, committedContents] = await Promise.all([
        readFile(join(outputA, generatedPath)),
        readFile(join(outputB, generatedPath)),
        readFile(join(publicPath, generatedPath)),
      ]);
      expect(contentsA).toEqual(contentsB);
      expect(contentsA).toEqual(committedContents);
    }

    const sequenceText = await readFile(join(outputA, "demo-sequence.json"), "utf8");
    const sidecar = await readFile(join(outputA, "demo-sequence.json.sha256"), "utf8");
    expect(sidecar).toBe(`${sha256Text(sequenceText)}  demo-sequence.json\n`);

    const sequence = JSON.parse(sequenceText) as {
      formatVersion: string;
      fixture: { sha256: string };
      frames: Array<{ report: unknown }>;
    };
    const copiedFixture = await readFile(
      join(outputA, "fixtures/correction-goal.ndjson"),
      "utf8",
    );
    const finalReport = JSON.parse(
      await readFile(join(outputA, "artifacts/correction-report.json"), "utf8"),
    ) as unknown;
    expect(sequence.formatVersion).toBe("matchflight-static-demo/v2");
    expect(sequence.fixture.sha256).toBe(sha256Text(copiedFixture));
    expect(sequence.frames[2]?.report).toEqual(finalReport);
    expect(sequence.frames[3]?.report).toEqual(finalReport);
  });

  it("writes the correction receipt selected by final-scene lineage", async () => {
    const inputPath = join(tmpdir(), `matchflight-static-input-${crypto.randomUUID()}.ndjson`);
    const outputPath = join(tmpdir(), `matchflight-static-output-${crypto.randomUUID()}`);
    temporaryPaths.push(inputPath, outputPath);
    await writeFile(
      inputPath,
      `${multiCorrectionFixture().map((input) => JSON.stringify(input)).join("\n")}\n`,
      "utf8",
    );

    await writeStaticDemoBundle(inputPath, outputPath);

    const sequence = JSON.parse(
      await readFile(join(outputPath, "demo-sequence.json"), "utf8"),
    ) as {
      frames: Array<{ lineage: { correctionReceiptId: string | null } }>;
    };
    const receipt = JSON.parse(
      await readFile(join(outputPath, "artifacts/correction-receipt.json"), "utf8"),
    ) as { receiptId: string };
    expect(receipt.receiptId).toBe(sequence.frames[3]?.lineage.correctionReceiptId);
  });
});
