import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  REPORT_UNKNOWN_FIELD_CASES,
  type MutablePersistedReport,
} from "./report-unknown-field-cases.js";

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

async function allocateLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolvePromise);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not allocate a loopback port");
  }
  await new Promise<void>((resolvePromise, reject) => {
    server.close((error) => (error ? reject(error) : resolvePromise()));
  });
  return address.port;
}

async function fetchWhenReady(url: string): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      return await fetch(url);
    } catch (error) {
      lastError = error;
      await new Promise((resolvePromise) => setTimeout(resolvePromise, 50));
    }
  }
  throw lastError;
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

  it.each(REPORT_UNKNOWN_FIELD_CASES)(
    "rejects an unbound $label field through verify and verify-demo",
    async ({ field, inject }) => {
      const reportPath = join(temporaryDirectory, "correction-report.json");
      const replayResult = runCli([
        "replay",
        "--input",
        relative(temporaryDirectory, correctionFixturePath),
        "--output",
        "correction-report.json",
      ]);
      expect(replayResult.status).toBe(0);

      const report = JSON.parse(
        await readFile(reportPath, "utf8"),
      ) as MutablePersistedReport;
      inject(report);
      await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);

      const invalidReport = runCli(["verify", "--report", "correction-report.json"]);
      expect(invalidReport.status).toBe(1);
      expect(invalidReport.stdout).toBe("");
      expect(invalidReport.stderr).toContain("unrecognized_keys");
      expect(invalidReport.stderr).toContain(field);

      const sequencePath = await copyPublicSequence();
      const sequence = JSON.parse(
        await readFile(sequencePath, "utf8"),
      ) as { frames: Array<{ report: MutablePersistedReport }> };
      inject(sequence.frames[1]!.report);
      await writeFile(sequencePath, `${JSON.stringify(sequence, null, 2)}\n`);

      const invalidSequence = runCli([
        "verify-demo",
        "--sequence",
        "public/demo-sequence.json",
      ]);
      expect(invalidSequence.status).toBe(1);
      expect(invalidSequence.stderr).toBe("");
      expect(JSON.parse(invalidSequence.stdout)).toMatchObject({ valid: false });
    },
  );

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

  it("exposes the explicit fixture endpoint in local fixture mode", async () => {
    const port = await allocateLoopbackPort();
    const child = spawn(
      process.execPath,
      [
        "--import",
        "tsx",
        cliPath,
        "serve-evidenceops",
        "--fixture",
        "--host",
        "127.0.0.1",
        "--port",
        String(port),
      ],
      {
        cwd: temporaryDirectory,
        env: {
          ...process.env,
          MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE: "false",
          MATCHFLIGHT_EVIDENCEOPS_TOKEN: "",
        },
      },
    );
    const exited = new Promise<void>((resolvePromise) => {
      child.once("exit", () => resolvePromise());
    });

    try {
      const baseUrl = `http://127.0.0.1:${port}`;
      const healthResponse = await fetchWhenReady(`${baseUrl}/health`);
      expect(healthResponse.status).toBe(200);
      const health = await healthResponse.json();
      expect(health.evidenceOps).toEqual({
        configured: true,
        liveCallVerified: false,
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
        fixtureAvailable: true,
      });

      const fixtureResponse = await fetch(`${baseUrl}/api/evidenceops/fixture`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          formatVersion: "evidenceops-request/v1",
          workflowName: "Customer renewal quote",
          sourceKey: "pricing-policy",
          originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
          correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
          downstreamOutputs: [
            {
              outputId: "renewal-email",
              kind: "customer-message",
              summary: "Quoted 15% discount",
            },
          ],
        }),
      });
      expect(fixtureResponse.status).toBe(200);
      expect(await fixtureResponse.json()).toMatchObject({
        formatVersion: "evidenceops-result/v1",
        mapper: { mode: "fixture" },
      });
    } finally {
      if (child.exitCode === null) child.kill("SIGTERM");
      await exited;
    }
  }, 15_000);
});
