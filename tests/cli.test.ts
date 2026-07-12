import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const cliPath = join(repositoryRoot, "src/cli.ts");
const correctionFixturePath = join(
  repositoryRoot,
  "fixtures/correction-goal.ndjson",
);
const publicSequencePath = join(repositoryRoot, "public/demo-sequence.json");

interface CliResult {
  status: number | null;
  stdout: string;
  stderr: string;
}

describe("MatchFlight CLI", () => {
  let temporaryDirectory: string;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(repositoryRoot, ".tmp-cli-"));
  });

  afterEach(async () => {
    await rm(temporaryDirectory, { recursive: true, force: true });
  });

  function runCli(args: readonly string[]): CliResult {
    return spawnSync(
      process.execPath,
      ["--import", "tsx", cliPath, ...args],
      {
        cwd: temporaryDirectory,
        encoding: "utf8",
      },
    );
  }

  async function copyPublicSequence(): Promise<string> {
    const publicDirectory = join(temporaryDirectory, "public");
    const sequencePath = join(publicDirectory, "demo-sequence.json");
    await mkdir(publicDirectory, { recursive: true });
    await copyFile(publicSequencePath, sequencePath);
    return sequencePath;
  }

  it("prints a stable correction summary and writes a cwd-relative report path", () => {
    const result = runCli([
      "replay",
      "--input",
      relative(temporaryDirectory, correctionFixturePath),
      "--output",
      "artifacts/correction-report.json",
    ]);

    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    const lines = result.stdout.trimEnd().split("\n");
    expect(lines.slice(0, 2)).toEqual([
      "PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION",
      "3 dependent agent outputs retracted",
    ]);
    expect(lines[3]).toBe("output artifacts/correction-report.json");
    expect(result.stdout).not.toContain("/Users/");
  });

  it("keeps report verification strict after replay", async () => {
    const reportPath = join(temporaryDirectory, "correction-report.json");
    const replayResult = runCli([
      "replay",
      "--input",
      relative(temporaryDirectory, correctionFixturePath),
      "--output",
      "correction-report.json",
    ]);
    expect(replayResult.status).toBe(0);

    const validResult = runCli(["verify", "--report", "correction-report.json"]);
    expect(validResult.status).toBe(0);
    expect(JSON.parse(validResult.stdout)).toMatchObject({ valid: true });

    const tampered = JSON.parse(await readFile(reportPath, "utf8")) as {
      counts: { accepted: number };
    };
    tampered.counts.accepted += 1;
    await writeFile(reportPath, `${JSON.stringify(tampered, null, 2)}\n`);

    const invalidResult = runCli(["verify", "--report", "correction-report.json"]);
    expect(invalidResult.status).toBe(1);
    expect(JSON.parse(invalidResult.stdout)).toMatchObject({ valid: false });
  });

  it("verifies the strict public v2 sequence and rejects integrity tampering", async () => {
    const sequencePath = await copyPublicSequence();

    const validResult = runCli([
      "verify-demo",
      "--sequence",
      "public/demo-sequence.json",
    ]);
    expect(validResult.status).toBe(0);
    expect(validResult.stderr).toBe("");
    expect(JSON.parse(validResult.stdout)).toMatchObject({ valid: true });

    const tampered = JSON.parse(await readFile(sequencePath, "utf8")) as {
      integrity: { checksum: string };
    };
    tampered.integrity.checksum = "0".repeat(64);
    await writeFile(sequencePath, `${JSON.stringify(tampered, null, 2)}\n`);

    const invalidResult = runCli([
      "verify-demo",
      "--sequence",
      "public/demo-sequence.json",
    ]);
    expect(invalidResult.status).toBe(1);
    expect(JSON.parse(invalidResult.stdout)).toMatchObject({ valid: false });
  });

  it("rejects demo schema tampering and documents all file commands", async () => {
    const sequencePath = await copyPublicSequence();
    const tampered = JSON.parse(await readFile(sequencePath, "utf8")) as {
      authority: { canSign: boolean };
    };
    tampered.authority.canSign = true;
    await writeFile(sequencePath, `${JSON.stringify(tampered, null, 2)}\n`);

    const invalidResult = runCli([
      "verify-demo",
      "--sequence",
      "public/demo-sequence.json",
    ]);
    expect(invalidResult.status).toBe(1);
    expect(JSON.parse(invalidResult.stdout)).toMatchObject({ valid: false });

    const usageResult = runCli([]);
    expect(usageResult.status).toBe(2);
    expect(usageResult.stderr).toContain("matchflight replay");
    expect(usageResult.stderr).toContain("matchflight verify --report");
    expect(usageResult.stderr).toContain("matchflight verify-demo --sequence");
  });
});
