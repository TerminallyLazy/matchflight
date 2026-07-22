#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";
import { MatchFlightEngine, verifyReport } from "./engine.js";
import {
  FixtureEvidenceMapper,
  GeminiEvidenceMapper,
} from "./gemini-evidence-mapper.js";
import { createReplaySummary, formatReplaySummary } from "./replay-summary.js";
import { startServer } from "./server.js";
import {
  resolveOptionalBoolean,
  resolveServeBinding,
} from "./serve-options.js";
import { verifyStaticDemoSequence } from "./static-demo-contract.js";
import { readNdjson, writeReport } from "./storage.js";
import { TxLineClient } from "./txline-client.js";

function valueAfter(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

function usage(): never {
  console.error(`Usage:
  matchflight replay --input <events.ndjson> --output <report.json>
  matchflight verify --report <report.json>
  matchflight verify-demo --sequence <demo-sequence.json>
  matchflight serve [--input <events.ndjson>] [--step-ms 900] [--host 127.0.0.1] [--port 4174]
  matchflight serve-evidenceops [--fixture] [--host 127.0.0.1] [--port 4174]
  matchflight serve-live --fixture <id> --output <report.json> [--host 127.0.0.1] [--port 4174]`);
  process.exit(2);
}

async function main(): Promise<void> {
  const [, , command, ...args] = process.argv;
  if (command === "replay") {
    const input = valueAfter(args, "--input");
    const output = valueAfter(args, "--output");
    if (!input || !output) usage();
    const report = new MatchFlightEngine().ingestMany(await readNdjson(resolve(input)));
    const resolvedOutput = resolve(output);
    await writeReport(resolvedOutput, report);
    const displayOutput = relative(process.cwd(), resolvedOutput) ||
      basename(resolvedOutput);
    console.log(formatReplaySummary(createReplaySummary(report, displayOutput)));
    return;
  }

  if (command === "verify") {
    const reportPath = valueAfter(args, "--report");
    if (!reportPath) usage();
    const report = JSON.parse(await readFile(resolve(reportPath), "utf8")) as unknown;
    const result = verifyReport(report);
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) process.exitCode = 1;
    return;
  }

  if (command === "verify-demo") {
    const sequencePath = valueAfter(args, "--sequence");
    if (!sequencePath) usage();
    const sequence = JSON.parse(
      await readFile(resolve(sequencePath), "utf8"),
    ) as unknown;
    const result = verifyStaticDemoSequence(sequence);
    console.log(JSON.stringify(result, null, 2));
    if (!result.valid) process.exitCode = 1;
    return;
  }

  if (command === "serve") {
    const input = valueAfter(args, "--input");
    const stepValue = valueAfter(args, "--step-ms");
    const { host, port } = resolveServeBinding(args, process.env);
    const stepMs = stepValue === undefined ? undefined : Number(stepValue);
    if (stepMs !== undefined && (!Number.isInteger(stepMs) || stepMs < 50)) {
      throw new Error("step-ms must be an integer of at least 50");
    }
    const running = await startServer({
      ...(input ? { inputPath: resolve(input) } : {}),
      ...(stepMs ? { stepMs } : {}),
      ...(process.env.MATCHFLIGHT_WRITE_TOKEN
        ? { writeToken: process.env.MATCHFLIGHT_WRITE_TOKEN }
        : {}),
      host,
      port,
    });
    console.log(`MatchFlight listening on ${running.url}`);
    return;
  }

  if (command === "serve-evidenceops") {
    const { host, port } = resolveServeBinding(args, process.env);
    const fixtureMode = args.includes("--fixture");
    const enableFixtureEndpoint = resolveOptionalBoolean(
      process.env.MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE,
      "MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE",
    );
    const project = process.env.GOOGLE_CLOUD_PROJECT;
    const location = process.env.GOOGLE_CLOUD_LOCATION ?? "us-central1";
    const model = process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    if (!fixtureMode && !project) {
      throw new Error(
        "serve-evidenceops requires GOOGLE_CLOUD_PROJECT; use --fixture only for an explicit local demo",
      );
    }
    const evidenceMapper = fixtureMode
      ? new FixtureEvidenceMapper()
      : new GeminiEvidenceMapper({ project: project!, location, model });
    const running = await startServer({
      evidenceMapper,
      mode: "empty",
      ...(process.env.MATCHFLIGHT_EVIDENCEOPS_TOKEN
        ? { evidenceOpsAccessToken: process.env.MATCHFLIGHT_EVIDENCEOPS_TOKEN }
        : {}),
      ...(fixtureMode
        ? { fixtureEvidenceMapper: evidenceMapper }
        : enableFixtureEndpoint
          ? { fixtureEvidenceMapper: new FixtureEvidenceMapper() }
          : {}),
      ...(!fixtureMode
        ? {
            evidenceOpsDeployment: {
              ...(process.env.K_REVISION
                ? { revision: process.env.K_REVISION }
                : {}),
              region: location,
            },
          }
        : {}),
      host,
      port,
    });
    console.log(
      `MatchFlight EvidenceOps listening on ${running.url}/evidenceops/ (${evidenceMapper.descriptor.mode})`,
    );
    return;
  }

  if (command === "serve-live") {
    const fixtureValue = valueAfter(args, "--fixture");
    const output = valueAfter(args, "--output");
    const fixtureId = Number(fixtureValue);
    const { host, port } = resolveServeBinding(args, process.env);
    if (!fixtureValue || !Number.isSafeInteger(fixtureId) || fixtureId < 0 || !output) usage();
    const baseUrl = process.env.TXLINE_BASE_URL;
    const guestJwt = process.env.TXLINE_GUEST_JWT;
    const apiToken = process.env.TXLINE_API_TOKEN;
    if (!baseUrl || !guestJwt || !apiToken) {
      throw new Error("serve-live requires TXLINE_BASE_URL, TXLINE_GUEST_JWT, and TXLINE_API_TOKEN");
    }

    const client = new TxLineClient({ baseUrl, guestJwt, apiToken });
    const engine = new MatchFlightEngine();
    const running = await startServer({
      engine,
      mode: "txline-live",
      host,
      port,
      ...(process.env.MATCHFLIGHT_WRITE_TOKEN
        ? { writeToken: process.env.MATCHFLIGHT_WRITE_TOKEN }
        : {}),
    });
    const controller = new AbortController();
    process.once("SIGINT", () => controller.abort());
    process.once("SIGTERM", () => controller.abort());
    console.log(`MatchFlight live view listening on ${running.url}`);

    try {
      await client.streamScores({
        fixtureId,
        signal: controller.signal,
        onEvent: async (event, metadata) => {
          const receipt = engine.ingest({ source: "txline-live", event });
          await writeReport(resolve(output), engine.report());
          console.log(JSON.stringify({
            sseId: metadata.sseId ?? null,
            decision: receipt.decision,
            identity: receipt.sourceReference.identity,
            reasonCodes: receipt.reasonCodes,
          }));
        },
      });
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      await running.close();
    }
    return;
  }

  usage();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
