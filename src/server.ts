import { createReadStream, existsSync } from "node:fs";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, resolve } from "node:path";
import { MatchFlightEngine } from "./engine.js";
import { ZodError } from "zod";
import { sha256Json } from "./canonical.js";
import {
  createEvidenceOpsOperationLog,
  EvidenceOpsRejectedError,
  runEvidenceOps,
} from "./evidence-ops.js";
import type {
  EvidenceMapper,
  EvidenceOpsOperationLog,
} from "./evidence-ops-contracts.js";
import { projectPredictionResolution } from "./prediction-resolution.js";
import { parseNdjson } from "./storage.js";

const MAX_REQUEST_BYTES = 1_048_576;
const DEFAULT_EVIDENCE_OPS_REQUEST_TIMEOUT_MS = 50_000;
const MAX_EVIDENCE_OPS_REQUEST_TIMEOUT_MS = 55_000;

class EvidenceOpsDeadlineError extends Error {
  constructor() {
    super("EvidenceOps request timed out");
    this.name = "EvidenceOpsDeadlineError";
  }
}

function hasWriteCapability(request: IncomingMessage, expectedToken: string): boolean {
  const expected = Buffer.from(`Bearer ${expectedToken}`, "utf8");
  const actual = Buffer.from(request.headers.authorization ?? "", "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function isSameHostOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function json(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value, null, 2);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(body);
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk);
    length += buffer.length;
    if (length > MAX_REQUEST_BYTES) throw new Error("request body exceeds 1 MiB");
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

function serveStatic(response: ServerResponse, publicDir: string, pathname: string): void {
  const relative = pathname === "/" ? "index.html" : pathname.slice(1);
  const fullPath = resolve(publicDir, relative);
  if (!fullPath.startsWith(`${resolve(publicDir)}/`) || !existsSync(fullPath)) {
    json(response, 404, { error: "not_found" });
    return;
  }
  const contentTypes: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".woff2": "font/woff2",
  };
  response.writeHead(200, {
    "Content-Type": contentTypes[extname(fullPath)] ?? "application/octet-stream",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  });
  createReadStream(fullPath).pipe(response);
}

export async function startServer(options: {
  inputPath?: string;
  port?: number;
  host?: string;
  publicDir?: string;
  evidenceOpsPublicDir?: string;
  engine?: MatchFlightEngine;
  mode?: "empty" | "synthetic-replay" | "txline-live";
  stepMs?: number;
  writeToken?: string;
  evidenceMapper?: EvidenceMapper;
  evidenceOpsAccessToken?: string;
  evidenceOpsLogger?: (record: EvidenceOpsOperationLog) => void;
  evidenceOpsRequestTimeoutMs?: number;
} = {}): Promise<{ close: () => Promise<void>; url: string }> {
  const engine = options.engine ?? new MatchFlightEngine();
  let replayInputs: unknown[] = [];
  let replayError: string | null = null;
  if (options.inputPath) {
    replayInputs = parseNdjson(await readFile(options.inputPath, "utf8"));
    if (!options.stepMs) engine.ingestMany(replayInputs);
  }

  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 4174;
  const publicDir = options.publicDir ?? join(process.cwd(), "public");
  const evidenceOpsPublicDir =
    options.evidenceOpsPublicDir ?? join(process.cwd(), "web", "evidenceops");
  const evidenceOpsRequestTimeoutMs =
    options.evidenceOpsRequestTimeoutMs ?? DEFAULT_EVIDENCE_OPS_REQUEST_TIMEOUT_MS;
  if (
    !Number.isSafeInteger(evidenceOpsRequestTimeoutMs) ||
    evidenceOpsRequestTimeoutMs < 1 ||
    evidenceOpsRequestTimeoutMs > MAX_EVIDENCE_OPS_REQUEST_TIMEOUT_MS
  ) {
    throw new TypeError(
      `evidenceOpsRequestTimeoutMs must be a positive integer no greater than ${MAX_EVIDENCE_OPS_REQUEST_TIMEOUT_MS}`,
    );
  }
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
      if (request.method === "GET" && url.pathname === "/health") {
        const report = engine.report();
        json(response, 200, {
          status: "ok",
          mode: options.mode ?? (options.inputPath ? "synthetic-replay" : "empty"),
          scope: report.scope,
          financialAuthority: report.financialAuthority,
          inputCount: report.inputCount,
          reportFingerprint: report.reportFingerprint,
          replayError,
          evidenceOps: options.evidenceMapper
            ? {
                configured: true,
                liveCallVerified: false,
                provider: options.evidenceMapper.descriptor.provider,
                mode: options.evidenceMapper.descriptor.mode,
                model: options.evidenceMapper.descriptor.model,
              }
            : { configured: false, liveCallVerified: false },
        });
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/report") {
        json(response, 200, engine.report());
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/resolution-demo") {
        json(response, 200, projectPredictionResolution(engine.report()));
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/replay") {
        const body = await readBody(request);
        if (!Array.isArray(body)) throw new Error("replay body must be an array of ingest envelopes");
        if (body.some((envelope) =>
          typeof envelope !== "object" || envelope === null || (envelope as { source?: unknown }).source !== "synthetic"
        )) {
          throw new Error("public replay accepts synthetic envelopes only");
        }
        json(response, 200, new MatchFlightEngine().ingestMany(body));
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/outputs") {
        if (!options.writeToken) {
          json(response, 403, { error: "write_disabled" });
          return;
        }
        if (!hasWriteCapability(request, options.writeToken) || !isSameHostOrigin(request)) {
          json(response, 403, { error: "forbidden" });
          return;
        }
        if (!(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
          json(response, 415, { error: "application_json_required" });
          return;
        }
        json(response, 201, engine.registerOutput(await readBody(request)));
        return;
      }
      if (request.method === "POST" && url.pathname === "/api/evidenceops") {
        if (!options.evidenceMapper) {
          json(response, 503, { error: "evidenceops_unavailable" });
          return;
        }
        if (!isSameHostOrigin(request)) {
          json(response, 403, { error: "forbidden" });
          return;
        }
        if (
          options.evidenceOpsAccessToken &&
          !hasWriteCapability(request, options.evidenceOpsAccessToken)
        ) {
          json(response, 403, { error: "forbidden" });
          return;
        }
        if (!(request.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
          json(response, 415, { error: "application_json_required" });
          return;
        }
        const startedAt = Date.now();
        const body = await readBody(request);
        const requestDigest = sha256Json(body);
        const fallbackRunId =
          `evidenceops-${requestDigest.slice(0, 12)}-${randomUUID().replaceAll("-", "").slice(0, 12)}`;
        const candidateOutputCount =
          typeof body === "object" &&
          body !== null &&
          Array.isArray((body as { downstreamOutputs?: unknown }).downstreamOutputs)
            ? (body as { downstreamOutputs: unknown[] }).downstreamOutputs.length
            : 0;
        const deadlineController = new AbortController();
        const deadline = setTimeout(() => {
          deadlineController.abort(new EvidenceOpsDeadlineError());
        }, evidenceOpsRequestTimeoutMs);
        try {
          const result = await runEvidenceOps(body, {
            mapper: options.evidenceMapper,
            signal: deadlineController.signal,
          });
          const record = createEvidenceOpsOperationLog({
            event: "evidenceops.completed",
            runId: result.runId,
            requestDigest,
            mapper: options.evidenceMapper.descriptor,
            candidateOutputCount,
            durationMs: Date.now() - startedAt,
            result,
          });
          (options.evidenceOpsLogger ?? ((entry) => console.info(JSON.stringify(entry))))(record);
          json(response, 200, result);
        } catch (error) {
          const record = createEvidenceOpsOperationLog({
            event: "evidenceops.failed",
            runId: fallbackRunId,
            requestDigest,
            mapper: options.evidenceMapper.descriptor,
            candidateOutputCount,
            durationMs: Date.now() - startedAt,
            error,
          });
          (options.evidenceOpsLogger ?? ((entry) => console.info(JSON.stringify(entry))))(record);
          const rejected =
            error instanceof EvidenceOpsRejectedError || error instanceof ZodError;
          const timedOut = error instanceof EvidenceOpsDeadlineError;
          json(response, rejected ? 422 : timedOut ? 504 : 502, {
            error: rejected
              ? "evidenceops_rejected"
              : timedOut
                ? "evidence_mapper_timeout"
                : "evidence_mapper_unavailable",
            message: rejected
              ? "The request or proposed dependency map did not pass deterministic validation."
              : timedOut
                ? "The evidence mapper exceeded the request deadline; no retraction was performed."
                : "The evidence mapper did not complete; no retraction was performed.",
            runId: fallbackRunId,
          });
        } finally {
          clearTimeout(deadline);
        }
        return;
      }
      if (request.method === "GET") {
        if (url.pathname === "/evidenceops") {
          response.writeHead(308, {
            Location: "/evidenceops/",
            "Cache-Control": "no-store",
          });
          response.end();
          return;
        }
        if (url.pathname.startsWith("/evidenceops/fonts/")) {
          serveStatic(
            response,
            publicDir,
            url.pathname.slice("/evidenceops".length),
          );
          return;
        }
        if (url.pathname.startsWith("/evidenceops/")) {
          serveStatic(
            response,
            evidenceOpsPublicDir,
            url.pathname.slice("/evidenceops".length),
          );
          return;
        }
        serveStatic(response, publicDir, url.pathname);
        return;
      }
      json(response, 405, { error: "method_not_allowed" });
    } catch (error) {
      json(response, 400, {
        error: "invalid_request",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

  await new Promise<void>((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolvePromise);
  });
  const address = server.address() as AddressInfo | null;
  if (!address) throw new Error("MatchFlight server did not expose a listening address");
  const replayTimers: NodeJS.Timeout[] = [];
  if (options.stepMs && replayInputs.length > 0) {
    replayInputs.forEach((input, index) => {
      replayTimers.push(setTimeout(() => {
        try {
          engine.ingestMany([input]);
        } catch (error) {
          replayError = error instanceof Error ? error.message : String(error);
        }
      }, options.stepMs! * (index + 1)));
    });
  }

  return {
    url: `http://${host}:${address.port}`,
    close: () => {
      for (const timer of replayTimers) clearTimeout(timer);
      return new Promise<void>((resolvePromise, reject) => {
        server.close((error) => (error ? reject(error) : resolvePromise()));
      });
    },
  };
}
