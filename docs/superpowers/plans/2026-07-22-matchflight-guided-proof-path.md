# MatchFlight EvidenceOps Guided Proof Path Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing EvidenceOps cockpit into a judge-first guided live-Vertex proof with truthful progress, an accessible validated correction cascade, a structured custom-workflow editor, and an explicit fail-closed fixture fallback.

**Architecture:** Preserve `runEvidenceOps` and `EvidenceRevisionTracker` as the only mapping-validation and correction authorities. Add a backward-compatible NDJSON progress protocol around the same server execution path, then split the vanilla browser client into focused state, transport, editor, cascade, and receipt modules. Host live Gemini execution on the existing Cloud Run path; keep GitHub Pages static and keep fixture execution separately configured and explicitly selected.

**Tech Stack:** Node.js 22, TypeScript 5.9, Zod 4, Vitest 4, vanilla HTML/CSS/ES modules, Fetch streaming with NDJSON, Playwright 1.61.1, Cloud Run, Vertex AI, `@google/genai` 2.13.

**Approved design:** `docs/superpowers/specs/2026-07-22-matchflight-guided-proof-path-design.md`

---

## Global constraints

- Work only in `/Users/lazy/Documents/sentinel-fix/matchflight-xprize` on `codex/xprize-evidenceops` unless the parent agent explicitly provides a different dedicated worktree.
- Inspect `git status --short` before every commit. Preserve unrelated user changes and stage only the files named by the active task.
- Use outside-in TDD: add one focused failing assertion, run it to observe the expected failure, implement the smallest production change, and rerun the focused test before broadening verification.
- Do not modify `src/engine.ts`, prediction-market adapters, TxLINE integration, the static public replay contract, or MatchFlight's core authority semantics.
- Keep the existing JSON behavior of `POST /api/evidenceops` compatible when the request does not opt into NDJSON.
- Never stream or log submitted source text, credentials, authorization headers, raw prompts, rejected dependency edges, or stack traces.
- Preserve `scope: "data_use_only"` and `financialAuthority: false`. Add no signing, settlement, custody, wallet, payment, or fund-movement capability.
- Never switch from Vertex AI to the fixture automatically. The fixture endpoint and every fixture result must be explicit and labeled.
- Do not claim a configured health check proves a completed live model call. Use `Vertex AI configured` before a run and `Vertex AI completed` only from a successful result.
- Keep GitHub Pages as the static MatchFlight overview. Do not label it as the live EvidenceOps endpoint.
- Do not deploy to an unrelated Google Cloud project. Actual Cloud Run deployment requires an exact purpose-specific project and least-privilege runtime service account supplied for MatchFlight.
- Do not submit the Devpost project, accept attestations, or record the final competition video during implementation.

---

## File map

### Add

- `src/evidence-ops-events.ts` — internal completed milestones plus strict public `evidenceops-event/v1` schemas and event factory.
- `tests/evidence-ops-events.test.ts` — event schema, sequence, privacy, and terminal-contract tests.
- `tests/evidence-ops-server.test.ts` — JSON compatibility, NDJSON streaming, explicit fixture, and fail-closed HTTP tests.
- `web/evidenceops/experience-state.js` — pure guided-experience state reducer and legal transitions.
- `web/evidenceops/evidenceops-client.js` — health, live/fixture request, NDJSON parsing, ordering, cancellation, and bounded error handling.
- `web/evidenceops/workflow-editor.js` — sample-to-editor conversion, structured output rows, validation, and keyboard movement.
- `web/evidenceops/cascade-renderer.js` — source diff, validated topological layers, reduced-motion state, and cascade rendering.
- `tests/evidenceops-browser-modules.test.ts` — DOM-free browser module unit tests.
- `playwright.evidenceops.config.ts` — local and deployed EvidenceOps browser-test configuration.
- `tests/browser/evidenceops.spec.ts` — guided live path, fallback, editor, accessibility, responsive, and reduced-motion acceptance tests.
- `scripts/verify-evidenceops-deployment.mjs` — fail-closed live deployment verifier that emits sanitized proof JSON.
- `tests/evidenceops-deployment-verifier.test.ts` — verifier acceptance and overclaim-rejection tests.

### Modify

- `src/evidence-ops.ts` — emit completed internal milestones without changing decisions.
- `src/evidence-ops-contracts.ts` — add a strict runtime `EvidenceOpsResultSchema` used by terminal progress events.
- `src/server.ts` — content negotiation, progress streaming, explicit fixture route, sanitized health metadata, and shared endpoint handling.
- `src/serve-options.ts` — strict deployment boolean parsing.
- `src/cli.ts` — optional fixture endpoint and deployment metadata wiring.
- `src/index.ts` — export the event protocol for typed consumers.
- `tests/evidence-ops.test.ts` — pipeline milestone and privacy assertions.
- `tests/server.test.ts` — preserve existing EvidenceOps page and health assertions after server extraction.
- `tests/serve-options.test.ts` — strict boolean environment cases.
- `.env.example` — explicit fixture-endpoint and Cloud Run metadata documentation.
- `scripts/deploy-evidenceops-cloud-run.sh` — validated fixture-endpoint setting and deployment revision-safe environment.
- `package.json` — focused EvidenceOps browser and deployment-verification scripts.
- `web/evidenceops/index.html` — guided ready, running, error, editor, cascade, and receipt regions.
- `web/evidenceops/evidenceops.js` — thin integration controller over the new modules.
- `web/evidenceops/evidenceops.css` — guided hierarchy, structured rows, graph, recovery, responsive, focus, and reduced-motion styles.
- `README.md` — exact live, static, fixture, and local commands.
- `docs/xprize/demo-script.md` — guided three-minute live proof sequence.
- `docs/xprize/README.md` — deployment-verification command and evidence boundary.
- `docs/xprize/submission-draft.md` — retain evidence gates while aligning the product walkthrough.

### Generated but not committed

- `artifacts/playwright-evidenceops/` — browser traces and failure screenshots.
- `artifacts/evidenceops-deployment-proof.json` — sanitized output captured from the deployment verifier after an authorized live deployment.
- final video files and Cloud Logging exports.

---

## Task 1: Emit completed milestones from the deterministic pipeline

**Files:**

- Add: `src/evidence-ops-events.ts`
- Modify: `src/evidence-ops.ts`
- Modify: `src/index.ts`
- Test: `tests/evidence-ops.test.ts`

- [ ] **Step 1: Add the failing milestone test**

Extend the existing successful pipeline test with a milestone collector:

```ts
import type { EvidenceOpsMilestone } from "../src/evidence-ops-events.js";

const milestones: EvidenceOpsMilestone[] = [];
const result = await runEvidenceOps(request, {
  mapper: new FixtureEvidenceMapper(),
  now: () => new Date("2026-07-22T12:00:00.000Z"),
  runIdFactory: () => "test-run-0001",
  onMilestone: (milestone) => milestones.push(milestone),
});

expect(milestones).toEqual([
  {
    type: "mapper.completed",
    mapper: {
      provider: "local-fixture",
      mode: "fixture",
      model: "deterministic-sample-v1",
    },
  },
  { type: "graph.validated", outputCount: 3, edgeCount: 3 },
  { type: "revision.applied", retractedOutputCount: 3 },
]);
expect(JSON.stringify(milestones)).not.toContain("Renewal discount");
expect(result.outcome.retractedOutputIds).toEqual([
  "renewal-email",
  "account-note",
  "forecast-rollup",
]);
```

The edge count is three: one direct source edge and two parent-output edges.

- [ ] **Step 2: Run the focused test and verify the missing API failure**

Run:

```bash
npm test -- tests/evidence-ops.test.ts
```

Expected: FAIL because `evidence-ops-events.js` and `onMilestone` do not exist.

- [ ] **Step 3: Add the internal milestone contract**

Create `src/evidence-ops-events.ts` with this complete internal union:

```ts
import type { EvidenceMapProposal } from "./evidence-ops-contracts.js";

export type EvidenceOpsMilestone =
  | {
      type: "mapper.completed";
      mapper: Omit<EvidenceMapProposal, "map">;
    }
  | {
      type: "graph.validated";
      outputCount: number;
      edgeCount: number;
    }
  | {
      type: "revision.applied";
      retractedOutputCount: number;
    };

export type EvidenceOpsMilestoneObserver = (
  milestone: EvidenceOpsMilestone,
) => void;
```

In `src/evidence-ops.ts`, add `onMilestone?: EvidenceOpsMilestoneObserver` to the options and emit:

```ts
options.onMilestone?.({
  type: "mapper.completed",
  mapper: {
    provider: proposal.provider,
    mode: proposal.mode,
    model: proposal.model,
    ...(proposal.resolvedModelVersion
      ? { resolvedModelVersion: proposal.resolvedModelVersion }
      : {}),
    ...(proposal.usage ? { usage: proposal.usage } : {}),
  },
});
```

Emit `graph.validated` only after `validateAndOrderMap` succeeds:

```ts
options.onMilestone?.({
  type: "graph.validated",
  outputCount: ordered.length,
  edgeCount: ordered.reduce(
    (count, output) =>
      count + output.parentOutputIds.length + (output.dependsOnSource ? 1 : 0),
    0,
  ),
});
```

Emit `revision.applied` only after the corrected receipt is confirmed as `RETRACT_DEPENDENTS`:

```ts
options.onMilestone?.({
  type: "revision.applied",
  retractedOutputCount: correctedReceipt.retractedOutputIds.length,
});
```

Do not include the map or source strings in a milestone. Export the milestone types from `src/index.ts`.

- [ ] **Step 4: Run focused and type checks**

Run:

```bash
npm test -- tests/evidence-ops.test.ts
npm run check
```

Expected: both PASS; all prior deterministic decisions and receipt fields remain unchanged.

- [ ] **Step 5: Commit the pipeline observer**

```bash
git add src/evidence-ops-events.ts src/evidence-ops.ts src/index.ts tests/evidence-ops.test.ts
git commit -m "feat: report EvidenceOps pipeline milestones"
```

---

## Task 2: Define the strict public progress-event contract

**Files:**

- Modify: `src/evidence-ops-events.ts`
- Modify: `src/evidence-ops-contracts.ts`
- Add: `tests/evidence-ops-events.test.ts`
- Modify: `src/index.ts`

- [ ] **Step 1: Write failing event-contract tests**

Create tests that build an event factory with a fixed clock and operation ID:

```ts
import { describe, expect, it } from "vitest";
import {
  EvidenceOpsEventSchema,
  createEvidenceOpsEventFactory,
} from "../src/evidence-ops-events.js";

describe("EvidenceOps public event protocol", () => {
  it("adds a stable operation ID and increasing sequence", () => {
    const next = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-1",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    });
    const accepted = next({
      type: "request.accepted",
      candidateOutputCount: 3,
    });
    const mapped = next({
      type: "mapper.completed",
      mapper: {
        provider: "local-fixture",
        mode: "fixture",
        model: "deterministic-sample-v1",
      },
    });

    expect(accepted).toMatchObject({
      formatVersion: "evidenceops-event/v1",
      operationId: "evidenceops-operation-1",
      sequence: 1,
      occurredAt: "2026-07-22T12:00:00.000Z",
    });
    expect(mapped.sequence).toBe(2);
    expect(EvidenceOpsEventSchema.parse(mapped)).toEqual(mapped);
  });

  it("keeps failures bounded and source-free", () => {
    const next = createEvidenceOpsEventFactory({
      operationId: "evidenceops-operation-2",
      now: () => new Date("2026-07-22T12:00:00.000Z"),
    });
    const failed = next({
      type: "run.failed",
      failedStage: "mapper",
      reasonCode: "MAPPER_UNAVAILABLE",
      retryable: true,
      mapper: {
        provider: "google-vertex-ai",
        mode: "vertex-ai",
        model: "gemini-2.5-flash",
      },
    });
    expect(EvidenceOpsEventSchema.parse(failed)).toEqual(failed);
    expect(JSON.stringify(failed)).not.toMatch(/source|prompt|credential|stack/i);
  });
});
```

- [ ] **Step 2: Run the event tests and verify failure**

Run: `npm test -- tests/evidence-ops-events.test.ts`

Expected: FAIL because the public schema and factory do not exist.

- [ ] **Step 3: Add the strict result schema used by terminal events**

Replace the handwritten `EvidenceOpsResult` interface in `src/evidence-ops-contracts.ts` with an inferred strict schema covering the same fields and literals:

```ts
export const EvidenceOpsResultSchema = z.object({
  formatVersion: z.literal("evidenceops-result/v1"),
  runId: z.string().min(1),
  executedAt: z.string().datetime(),
  workflowName: z.string().min(1).max(120),
  sourceKey: IdentifierSchema,
  mapper: z.object({
    provider: z.enum(["google-vertex-ai", "local-fixture"]),
    mode: z.enum(["vertex-ai", "fixture"]),
    model: z.string().min(1),
    resolvedModelVersion: z.string().min(1).optional(),
    usage: z.object({
      promptTokenCount: z.number().int().nonnegative().optional(),
      candidatesTokenCount: z.number().int().nonnegative().optional(),
      totalTokenCount: z.number().int().nonnegative().optional(),
    }).strict().optional(),
  }).strict(),
  mapSummary: z.string().min(1).max(500),
  revisions: z.object({
    original: z.object({
      revision: z.number().int().positive(),
      sourceIdentity: z.string().min(1),
      semanticDigest: z.string().regex(/^[a-f0-9]{64}$/),
    }).strict(),
    corrected: z.object({
      revision: z.number().int().positive(),
      sourceIdentity: z.string().min(1),
      semanticDigest: z.string().regex(/^[a-f0-9]{64}$/),
    }).strict(),
  }).strict(),
  outputs: z.array(z.object({
    outputId: IdentifierSchema,
    kind: z.string().min(1).max(80),
    summary: z.string().min(1).max(500),
    dependsOnSource: z.boolean(),
    parentOutputIds: z.array(IdentifierSchema).max(12),
    status: z.enum(["unaffected", "active", "retracted"]),
  }).strict()).min(1).max(12),
  outcome: z.object({
    decision: z.literal("RETRACT_DEPENDENTS"),
    reason: z.literal("SOURCE_SEMANTIC_SUPERSEDED"),
    retractedOutputIds: z.array(IdentifierSchema).max(12),
  }).strict(),
  receipt: z.object({
    receiptId: z.string().regex(/^[a-f0-9]{64}$/),
    decision: z.literal("RETRACT_DEPENDENTS"),
    reasonCodes: z.array(z.string().min(1)),
    sourceIdentity: z.string().min(1),
    supersedesSourceIdentity: z.string().min(1).optional(),
    retractedOutputIds: z.array(IdentifierSchema).max(12),
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
  }).strict(),
  authority: z.object({
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
    canSign: z.literal(false),
    canSettle: z.literal(false),
    canMoveFunds: z.literal(false),
    inputRetention: z.literal("none"),
    rawCustomerTextLogged: z.literal(false),
  }).strict(),
}).strict();

export type EvidenceOpsResult = z.infer<typeof EvidenceOpsResultSchema>;
```

Add `expect(EvidenceOpsResultSchema.parse(result)).toEqual(result)` to the existing successful pipeline test before changing event schemas.

- [ ] **Step 4: Implement `evidenceops-event/v1`**

Use strict Zod objects and a discriminated union. Define these exact event payloads:

```ts
export type EvidenceOpsFailureStage = "mapper" | "graph_validation" | "revision";

export type EvidenceOpsFailureReasonCode =
  | "MAPPER_UNAVAILABLE"
  | "UNSAFE_PROPOSAL_BLOCKED"
  | "REVISION_REJECTED"
  | "UNEXPECTED_FAILURE";

export type EvidenceOpsEventInput =
  | { type: "request.accepted"; candidateOutputCount: number }
  | Extract<EvidenceOpsMilestone, { type: "mapper.completed" }>
  | Extract<EvidenceOpsMilestone, { type: "graph.validated" }>
  | Extract<EvidenceOpsMilestone, { type: "revision.applied" }>
  | { type: "run.completed"; result: EvidenceOpsResult }
  | {
      type: "run.failed";
      failedStage: EvidenceOpsFailureStage;
      reasonCode: EvidenceOpsFailureReasonCode;
      retryable: boolean;
      mapper: EvidenceMapper["descriptor"];
    };
```

Every public event adds:

```ts
{
  formatVersion: "evidenceops-event/v1";
  operationId: string;
  sequence: number;
  occurredAt: string;
}
```

Use `EvidenceOpsResultSchema` for `run.completed.result`. `createEvidenceOpsEventFactory` must close over its sequence counter, return a fresh strict object, and reject an empty operation ID. Do not add optional arbitrary metadata.

- [ ] **Step 5: Run focused, type, and privacy checks**

Run:

```bash
npm test -- tests/evidence-ops-events.test.ts tests/evidence-ops.test.ts
npm run check
```

Expected: PASS. Serializing every non-terminal event must not contain the sample source text or dependency-edge arrays from the model proposal.

- [ ] **Step 6: Commit the event contract**

```bash
git add src/evidence-ops-events.ts src/evidence-ops-contracts.ts src/index.ts tests/evidence-ops.test.ts tests/evidence-ops-events.test.ts
git commit -m "feat: define EvidenceOps progress events"
```

---

## Task 3: Add backward-compatible NDJSON and explicit fixture HTTP paths

**Files:**

- Modify: `src/server.ts`
- Add: `tests/evidence-ops-server.test.ts`
- Modify: `tests/server.test.ts`

- [ ] **Step 1: Write failing HTTP contract tests**

Move the EvidenceOps request fixture into the new test file and add these cases:

```ts
it("streams one ordered terminal EvidenceOps sequence", async () => {
  const running = await startServer({
    port: 0,
    evidenceMapper: new FixtureEvidenceMapper(),
    evidenceOpsOperationIdFactory: () => "operation-stream-1",
  });
  closeCallbacks.push(running.close);

  const response = await fetch(`${running.url}/api/evidenceops`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    body: JSON.stringify(payload),
  });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/x-ndjson");
  const events = (await response.text())
    .trim()
    .split("\n")
    .map((line) => EvidenceOpsEventSchema.parse(JSON.parse(line)));
  expect(events.map(({ type }) => type)).toEqual([
    "request.accepted",
    "mapper.completed",
    "graph.validated",
    "revision.applied",
    "run.completed",
  ]);
  expect(new Set(events.map(({ operationId }) => operationId))).toEqual(
    new Set(["operation-stream-1"]),
  );
  expect(events.map(({ sequence }) => sequence)).toEqual([1, 2, 3, 4, 5]);
  expect(JSON.stringify(events)).not.toContain(payload.originalSource);
});
```

Add separate tests that prove:

- a request without the NDJSON `Accept` header still returns `application/json` and `evidenceops-result/v1`;
- invalid request-contract input returns a pre-stream JSON `422` response;
- mapper failure streams `request.accepted` followed by exactly one `run.failed` event and no `run.completed`;
- `/api/evidenceops/fixture` returns `503 fixture_unavailable` when no fixture mapper is configured;
- an explicitly configured fixture mapper returns mode `fixture` from `/api/evidenceops/fixture`;
- a failed live mapper never invokes the fixture mapper;
- origin, capability, media type, and request-size gates apply to both endpoints.

- [ ] **Step 2: Run the new server test and verify failure**

Run: `npm test -- tests/evidence-ops-server.test.ts`

Expected: FAIL because streaming options, the operation-ID factory, and fixture endpoint do not exist.

- [ ] **Step 3: Extract one shared request handler**

In `src/server.ts`, add options:

```ts
fixtureEvidenceMapper?: EvidenceMapper;
evidenceOpsOperationIdFactory?: () => string;
evidenceOpsDeployment?: {
  revision?: string;
  region?: string;
};
```

Add exact media negotiation:

```ts
function wantsEvidenceOpsStream(request: IncomingMessage): boolean {
  return (request.headers.accept ?? "")
    .split(",")
    .map((value) => value.split(";", 1)[0]!.trim().toLowerCase())
    .includes("application/x-ndjson");
}
```

Pre-validate origin, capability, content type, size, JSON, and `EvidenceOpsRequestSchema` before writing NDJSON headers. Return bounded JSON errors for those failures.

Create one internal `executeEvidenceOpsRequest` function that receives the selected mapper and:

1. creates `operationId`;
2. creates the event factory;
3. writes `request.accepted` after contract validation;
4. forwards completed `runEvidenceOps` milestones;
5. writes `run.completed` or exactly one `run.failed`;
6. writes exactly one existing operation log;
7. ends the response once.

Use these headers after the stream begins:

```ts
response.writeHead(200, {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
});
```

Serialize each event with `response.write(`${JSON.stringify(event)}\n`)`.

Track failure stage from the last completed milestone:

```ts
let failedStage: EvidenceOpsFailureStage = "mapper";
const onMilestone = (milestone: EvidenceOpsMilestone) => {
  emit(milestone);
  if (milestone.type === "mapper.completed") failedStage = "graph_validation";
  if (milestone.type === "graph.validated") failedStage = "revision";
};
```

Map an `EvidenceOpsRejectedError` during `graph_validation` to `UNSAFE_PROPOSAL_BLOCKED` with `retryable: false`. Map a failure before `mapper.completed` to `MAPPER_UNAVAILABLE` with `retryable: true`, a failure during `revision` to `REVISION_REJECTED` with `retryable: false`, and any otherwise uncategorized failure to `UNEXPECTED_FAILURE` with `retryable: false`. Keep the JSON error status behavior at `422` or `502` for non-stream callers.

- [ ] **Step 4: Add the explicit fixture route without fallback**

Route exactly:

```ts
if (
  request.method === "POST" &&
  (url.pathname === "/api/evidenceops" ||
    url.pathname === "/api/evidenceops/fixture")
) {
  const fixtureRequest = url.pathname.endsWith("/fixture");
  const mapper = fixtureRequest ? options.fixtureEvidenceMapper : options.evidenceMapper;
  if (!mapper) {
    json(response, 503, {
      error: fixtureRequest ? "fixture_unavailable" : "evidenceops_unavailable",
    });
    return;
  }
  await handleEvidenceOpsRequest(request, response, mapper, options);
  return;
}
```

Do not catch a live error and call the fixture route or mapper.

- [ ] **Step 5: Run focused and regression tests**

Run:

```bash
npm test -- tests/evidence-ops-server.test.ts tests/server.test.ts tests/evidence-ops.test.ts
npm run check
```

Expected: PASS; the existing static and JSON surfaces remain unchanged.

- [ ] **Step 6: Commit the HTTP transport**

```bash
git add src/server.ts tests/evidence-ops-server.test.ts tests/server.test.ts
git commit -m "feat: stream EvidenceOps progress safely"
```

---

## Task 4: Wire deployment metadata and explicit fixture configuration

**Files:**

- Modify: `src/serve-options.ts`
- Modify: `tests/serve-options.test.ts`
- Modify: `src/cli.ts`
- Modify: `src/server.ts`
- Modify: `tests/evidence-ops-server.test.ts`
- Modify: `.env.example`
- Modify: `scripts/deploy-evidenceops-cloud-run.sh`

- [ ] **Step 1: Write failing strict-boolean tests**

Add to `tests/serve-options.test.ts`:

```ts
import { resolveOptionalBoolean } from "../src/serve-options.js";

it("accepts only explicit deployment booleans", () => {
  expect(resolveOptionalBoolean(undefined, "FEATURE_FLAG")).toBe(false);
  expect(resolveOptionalBoolean("true", "FEATURE_FLAG")).toBe(true);
  expect(resolveOptionalBoolean("false", "FEATURE_FLAG")).toBe(false);
  expect(() => resolveOptionalBoolean("1", "FEATURE_FLAG")).toThrow(
    "FEATURE_FLAG must be true or false",
  );
});
```

Add a server assertion that health includes:

```ts
expect(health.evidenceOps).toMatchObject({
  configured: true,
  liveCallVerified: false,
  fixtureAvailable: true,
  deployment: {
    revision: "matchflight-evidenceops-00007-abc",
    region: "us-central1",
  },
});
```

- [ ] **Step 2: Run focused tests and verify failure**

Run:

```bash
npm test -- tests/serve-options.test.ts tests/evidence-ops-server.test.ts
```

Expected: FAIL because strict boolean parsing and health deployment metadata do not exist.

- [ ] **Step 3: Implement strict configuration and CLI wiring**

Add to `src/serve-options.ts`:

```ts
export function resolveOptionalBoolean(
  value: string | undefined,
  name: string,
): boolean {
  if (value === undefined || value === "") return false;
  if (value === "true") return true;
  if (value === "false") return false;
  throw new Error(`${name} must be true or false`);
}
```

In `serve-evidenceops`, resolve:

```ts
const enableFixtureEndpoint = resolveOptionalBoolean(
  process.env.MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE,
  "MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE",
);
```

When `--fixture` is present, keep the existing fixture-only local server. Otherwise create the Gemini mapper and pass:

```ts
...(enableFixtureEndpoint
  ? { fixtureEvidenceMapper: new FixtureEvidenceMapper() }
  : {}),
evidenceOpsDeployment: {
  ...(process.env.K_REVISION ? { revision: process.env.K_REVISION } : {}),
  region: location,
},
```

Health may expose configured provider, mode, model, `fixtureAvailable`, revision, and region. It must keep `liveCallVerified: false`; a health request does not call Gemini.

- [ ] **Step 4: Harden deployment configuration**

In `.env.example`, document:

```text
# Explicitly expose POST /api/evidenceops/fixture beside a live deployment.
# No live request falls back to it automatically.
MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE=false
```

In `scripts/deploy-evidenceops-cloud-run.sh`, add:

```bash
enable_fixture="${MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE:-false}"
if [[ "$enable_fixture" != "true" && "$enable_fixture" != "false" ]]; then
  echo "MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE must be true or false." >&2
  exit 2
fi
```

Append `MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE=${enable_fixture}` to the existing `--set-env-vars` value. Do not weaken authentication, identity, concurrency, instance, or timeout bounds.

- [ ] **Step 5: Run configuration, server, and shell checks**

Run:

```bash
npm test -- tests/serve-options.test.ts tests/evidence-ops-server.test.ts
npm run check
bash -n scripts/deploy-evidenceops-cloud-run.sh
```

Expected: PASS.

- [ ] **Step 6: Commit deployment wiring**

```bash
git add src/serve-options.ts tests/serve-options.test.ts src/cli.ts src/server.ts tests/evidence-ops-server.test.ts .env.example scripts/deploy-evidenceops-cloud-run.sh
git commit -m "feat: configure explicit EvidenceOps fixture mode"
```

---

## Task 5: Build the browser protocol client and guided state reducer

**Files:**

- Add: `web/evidenceops/experience-state.js`
- Add: `web/evidenceops/evidenceops-client.js`
- Add: `tests/evidenceops-browser-modules.test.ts`

- [ ] **Step 1: Write failing state and chunked-stream tests**

Create DOM-free tests using dynamic imports:

```ts
import { describe, expect, it } from "vitest";
import {
  createExperienceState,
  transitionExperience,
} from "../web/evidenceops/experience-state.js";
import {
  EvidenceOpsProtocolError,
  consumeEvidenceOpsStream,
} from "../web/evidenceops/evidenceops-client.js";

const successfulEvents = [
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 1,
    occurredAt: "2026-07-22T12:00:00.000Z",
    type: "request.accepted",
    candidateOutputCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 2,
    occurredAt: "2026-07-22T12:00:01.000Z",
    type: "mapper.completed",
    mapper: {
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-2.5-flash",
    },
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 3,
    occurredAt: "2026-07-22T12:00:02.000Z",
    type: "graph.validated",
    outputCount: 3,
    edgeCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 4,
    occurredAt: "2026-07-22T12:00:03.000Z",
    type: "revision.applied",
    retractedOutputCount: 3,
  },
  {
    formatVersion: "evidenceops-event/v1",
    operationId: "operation-browser-1",
    sequence: 5,
    occurredAt: "2026-07-22T12:00:04.000Z",
    type: "run.completed",
    result: {
      formatVersion: "evidenceops-result/v1",
      mapper: { mode: "vertex-ai" },
      outcome: { retractedOutputIds: ["renewal-email", "account-note", "forecast-rollup"] },
      authority: { scope: "data_use_only", financialAuthority: false },
    },
  },
];

it("permits only the approved guided transitions", () => {
  const checking = createExperienceState();
  const ready = transitionExperience(checking, {
    type: "HEALTH_READY",
    runtime: { mode: "vertex-ai", model: "gemini-2.5-flash" },
  });
  const running = transitionExperience(ready, {
    type: "RUN_STARTED",
    mode: "vertex-ai",
  });
  expect(running).toMatchObject({ view: "running", mode: "vertex-ai" });
  expect(() =>
    transitionExperience(checking, { type: "RUN_COMPLETED", result: {} }),
  ).toThrow("illegal EvidenceOps transition");
});

it("parses NDJSON across arbitrary byte chunks", async () => {
  const lines = successfulEvents.map((event) => JSON.stringify(event)).join("\n") + "\n";
  const chunks = [lines.slice(0, 17), lines.slice(17, 83), lines.slice(83)];
  const response = new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "application/x-ndjson" } },
  );
  const observed: unknown[] = [];
  const result = await consumeEvidenceOpsStream(response, (event) => observed.push(event));
  expect(observed).toEqual(successfulEvents);
  expect(result.formatVersion).toBe("evidenceops-result/v1");
});
```

Add rejection cases for skipped sequence, changed operation ID, illegal event order, duplicate terminal event, missing terminal event, non-NDJSON content type, and a pre-stream JSON error.

- [ ] **Step 2: Run the module test and verify failure**

Run: `npm test -- tests/evidenceops-browser-modules.test.ts`

Expected: FAIL because both browser modules are absent.

- [ ] **Step 3: Implement the pure experience reducer**

`createExperienceState()` returns:

```js
{
  view: "checking",
  mode: null,
  runtime: null,
  operationId: null,
  completedStages: [],
  result: null,
  error: null,
}
```

`transitionExperience(state, action)` returns a new frozen object. Support these actions and no others:

```text
HEALTH_READY: checking|error → ready
HEALTH_UNAVAILABLE: checking|ready → error
OPEN_EDITOR: ready|complete|error → editing
RUN_STARTED: ready|editing|complete|error → running
MILESTONE_RECEIVED: running → running
RUN_COMPLETED: running → cascade
CASCADE_FINISHED: cascade → complete
RUN_FAILED: running → error
RESET_READY: complete|editing|error → ready
```

Reject illegal transitions with an `Error` containing the current view and action type. Keep fixture mode in `state.mode`; do not infer it from a failed live request.

- [ ] **Step 4: Implement the fail-closed stream client**

`evidenceops-client.js` exports:

```js
export class EvidenceOpsProtocolError extends Error {}
export async function inspectEvidenceOpsRuntime({ signal } = {}) {}
export async function runEvidenceOpsRequest({ request, mode, token, signal, onEvent }) {}
export async function consumeEvidenceOpsStream(response, onEvent) {}
```

Use `/api/evidenceops` for `vertex-ai` and `/api/evidenceops/fixture` for `fixture`. Send `Content-Type: application/json` and `Accept: application/x-ndjson`. Add `Authorization` only when a non-empty token is supplied.

Validate every event's version, non-empty operation ID, positive integer sequence, legal type order, stable operation ID, and one terminal event. Return only the `run.completed.result`. Convert `run.failed` into a typed error carrying `operationId`, `failedStage`, `reasonCode`, `retryable`, and `mapper`. Never initiate a fixture request inside this function after a live error.

- [ ] **Step 5: Run module and regression tests**

Run:

```bash
npm test -- tests/evidenceops-browser-modules.test.ts
npm run check
```

Expected: PASS. The browser files remain dependency-free ES modules.

- [ ] **Step 6: Commit browser protocol foundations**

```bash
git add web/evidenceops/experience-state.js web/evidenceops/evidenceops-client.js tests/evidenceops-browser-modules.test.ts
git commit -m "feat: add EvidenceOps guided browser protocol"
```

---

## Task 6: Replace pipe syntax with a structured workflow editor

**Files:**

- Add: `web/evidenceops/workflow-editor.js`
- Modify: `tests/evidenceops-browser-modules.test.ts`
- Modify: `web/evidenceops/index.html`
- Modify: `web/evidenceops/evidenceops.css`

- [ ] **Step 1: Write failing workflow-draft tests**

Add tests for these exports:

```ts
import {
  SAMPLE_WORKFLOW,
  createRequestFromDraft,
  moveOutput,
} from "../web/evidenceops/workflow-editor.js";

it("turns the editable sample into the bounded request contract", () => {
  expect(createRequestFromDraft(structuredClone(SAMPLE_WORKFLOW))).toEqual({
    formatVersion: "evidenceops-request/v1",
    workflowName: "Customer renewal quote",
    sourceKey: "pricing-policy",
    originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
    correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
    downstreamOutputs: [
      { outputId: "renewal-email", kind: "customer-message", summary: "Quoted 15% discount" },
      { outputId: "account-note", kind: "crm-note", summary: "Recorded discounted total" },
      { outputId: "forecast-rollup", kind: "forecast", summary: "Included renewal value" },
    ],
  });
});

it("rejects duplicate IDs and equal source revisions", () => {
  const duplicate = structuredClone(SAMPLE_WORKFLOW);
  duplicate.outputs[1].outputId = duplicate.outputs[0].outputId;
  expect(() => createRequestFromDraft(duplicate)).toThrow("output IDs must be unique");
  const equal = structuredClone(SAMPLE_WORKFLOW);
  equal.correctedSource = equal.originalSource;
  expect(() => createRequestFromDraft(equal)).toThrow(
    "Corrected source must differ from the original source",
  );
});

it("moves output rows without mutating the source array", () => {
  const moved = moveOutput(SAMPLE_WORKFLOW.outputs, 2, -1);
  expect(moved.map(({ outputId }) => outputId)).toEqual([
    "renewal-email",
    "forecast-rollup",
    "account-note",
  ]);
  expect(SAMPLE_WORKFLOW.outputs[1].outputId).toBe("account-note");
});
```

Also test the 1–12 output limit, identifier regex, maximum lengths, blank fields, and a new row whose default kind is `agent-output`.

- [ ] **Step 2: Run the focused test and verify failure**

Run: `npm test -- tests/evidenceops-browser-modules.test.ts`

Expected: FAIL because the editor module does not exist.

- [ ] **Step 3: Implement the pure draft contract and DOM editor**

Export:

```js
export const SAMPLE_WORKFLOW = Object.freeze({
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Annual plan: $1,200. Renewal discount: 15%.",
  correctedSource: "Annual plan: $1,200. Renewal discount: 10%.",
  outputs: Object.freeze([
    Object.freeze({ outputId: "renewal-email", kind: "customer-message", summary: "Quoted 15% discount" }),
    Object.freeze({ outputId: "account-note", kind: "crm-note", summary: "Recorded discounted total" }),
    Object.freeze({ outputId: "forecast-rollup", kind: "forecast", summary: "Included renewal value" }),
  ]),
});
```

`createRequestFromDraft` trims values, validates the same bounds as `EvidenceOpsRequestSchema`, and returns a fresh request. `createWorkflowEditor({ root, initialDraft, onChange })` owns row rendering, add, remove, move up, move down, clear, `reportValidity`, and `request()`.

Each row contains labeled output ID, kind, and summary inputs plus buttons named **Move output up**, **Move output down**, and **Remove output**. Disable impossible movement controls and removal when one row remains. Adding the thirteenth row must be impossible and announced in the editor status region.

- [ ] **Step 4: Add the structured editor region**

Replace the pipe-delimited `downstream-outputs` textarea with:

```html
<section id="editor-view" class="experience-view" aria-labelledby="editor-title" hidden>
  <header class="section-heading">
    <span>Custom workflow / structured</span>
    <h2 id="editor-title">Try your own correction</h2>
  </header>
  <form id="evidence-form" novalidate>
    <div class="field-row field-row--two">
      <label><span>Workflow name</span><input id="workflow-name" maxlength="120" required /></label>
      <label><span>Source key</span><input id="source-key" maxlength="128" pattern="[a-zA-Z0-9._:-]+" required /></label>
    </div>
    <div class="field-row field-row--two">
      <label><span>Original source</span><textarea id="original-source" maxlength="10000" required></textarea></label>
      <label><span>Corrected source</span><textarea id="corrected-source" maxlength="10000" required></textarea></label>
    </div>
    <div class="output-editor-heading">
      <div><span>Downstream outputs</span><p>One to twelve bounded candidates.</p></div>
      <button id="add-output" class="button button--quiet" type="button">Add output</button>
    </div>
    <div id="output-rows" class="output-rows"></div>
    <p id="editor-status" class="form-status" role="status" aria-live="polite"></p>
    <div class="form-actions">
      <button id="run-custom-live" class="button button--primary" type="submit">Run live evidence check</button>
      <button id="clear-workflow" class="button button--quiet" type="button">Clear workflow</button>
      <button id="close-editor" class="text-button" type="button">Back to sample</button>
    </div>
  </form>
</section>
```

Retain the protected bearer-token disclosure and public/sanitized-input notice inside the form.

- [ ] **Step 5: Style and verify the editor**

Add `.output-rows`, `.output-row`, `.output-row__fields`, and `.output-row__actions` styles. Desktop uses three field columns plus a narrow action column; below 760px every field and control is full-width. Every focusable control uses the existing blue focus ring. Do not use drag-only interaction.

Run:

```bash
npm test -- tests/evidenceops-browser-modules.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 6: Commit the editor**

```bash
git add web/evidenceops/workflow-editor.js tests/evidenceops-browser-modules.test.ts web/evidenceops/index.html web/evidenceops/evidenceops.css
git commit -m "feat: add structured EvidenceOps workflow editor"
```

---

## Task 7: Build the validated source diff and correction cascade

**Files:**

- Add: `web/evidenceops/cascade-renderer.js`
- Modify: `tests/evidenceops-browser-modules.test.ts`
- Modify: `web/evidenceops/index.html`
- Modify: `web/evidenceops/evidenceops.css`

- [ ] **Step 1: Write failing layer and diff tests**

Add:

```ts
import {
  buildCascadeLayers,
  createBoundedSourceDiff,
} from "../web/evidenceops/cascade-renderer.js";

it("orders direct before transitive retractions", () => {
  expect(buildCascadeLayers(validatedResult)).toEqual([
    ["renewal-email"],
    ["account-note"],
    ["forecast-rollup"],
  ]);
});

it("keeps unaffected outputs visible outside the cascade", () => {
  const result = structuredClone(validatedResult);
  result.outputs.push({
    outputId: "unrelated-note",
    kind: "note",
    summary: "Not pricing dependent",
    dependsOnSource: false,
    parentOutputIds: [],
    status: "unaffected",
  });
  expect(buildCascadeLayers(result)).toEqual([
    ["renewal-email"],
    ["account-note"],
    ["forecast-rollup"],
  ]);
});

it("bounds long source context without model interpretation", () => {
  const original = `${"A".repeat(200)}15%${"B".repeat(200)}`;
  const corrected = `${"A".repeat(200)}10%${"B".repeat(200)}`;
  const diff = createBoundedSourceDiff(original, corrected, 40);
  expect(diff.original.changed).toBe("5");
  expect(diff.corrected.changed).toBe("0");
  expect(diff.original.before.length).toBeLessThanOrEqual(40);
  expect(diff.original.after.length).toBeLessThanOrEqual(40);
});
```

Add cases for branching dependencies, multiple direct nodes, zero impact, unknown parent rejection, and stable request-order tie breaking.

- [ ] **Step 2: Run the module test and verify failure**

Run: `npm test -- tests/evidenceops-browser-modules.test.ts`

Expected: FAIL because the cascade module does not exist.

- [ ] **Step 3: Implement pure cascade derivation**

`buildCascadeLayers(result)` must:

1. verify every parent ID belongs to `result.outputs`;
2. seed layer zero from retracted outputs with `dependsOnSource: true`;
3. add a retracted output only after every retracted parent is in an earlier layer;
4. preserve the original `result.outputs` order within a layer;
5. throw `Validated result contains an unresolved dependency graph` if retracted nodes remain.

`createBoundedSourceDiff(original, corrected, contextLength = 80)` finds the longest common prefix and suffix, returns bounded surrounding context plus changed spans, and returns full original/corrected strings separately for explicit expansion. It performs no summarization.

Export `renderCascade({ root, request, result, reducedMotion, onComplete })`. It creates source, edge, output, status, and text-list elements only with `textContent`; it never injects user content through `innerHTML`.

- [ ] **Step 4: Add the cascade and text-equivalent regions**

Add these exact result containers:

```html
<section id="cascade-panel" class="cascade-panel" aria-labelledby="cascade-title" hidden>
  <header class="section-heading">
    <span>Validated correction / causal order</span>
    <h2 id="cascade-title">Every affected decision changes with the source</h2>
  </header>
  <div id="source-diff" class="source-diff"></div>
  <div id="cascade-graph" class="cascade-graph" role="img" aria-label="Validated correction dependency graph"></div>
  <ol id="cascade-text" class="cascade-text" aria-label="Text correction cascade"></ol>
  <button id="skip-cascade" class="text-button" type="button">Show final state</button>
</section>
```

Keep the existing receipt and `Who did what` data, but place them after this panel.

- [ ] **Step 5: Add causal and reduced-motion styling**

Use existing color semantics: evidence blue for stable source state, red only for retracted nodes, muted neutral for unaffected nodes, and green for validated boundary labels. Set each animated node's delay from its validated layer. Keep total delay plus transition below 1.5 seconds for twelve outputs. Under `prefers-reduced-motion: reduce`, set transition and animation duration to `0.01ms` and reveal the final statuses immediately.

Run:

```bash
npm test -- tests/evidenceops-browser-modules.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 6: Commit the cascade**

```bash
git add web/evidenceops/cascade-renderer.js tests/evidenceops-browser-modules.test.ts web/evidenceops/index.html web/evidenceops/evidenceops.css
git commit -m "feat: visualize validated correction cascades"
```

---

## Task 8: Integrate the judge-first guided experience and recovery flow

**Files:**

- Modify: `web/evidenceops/index.html`
- Modify: `web/evidenceops/evidenceops.js`
- Modify: `web/evidenceops/evidenceops.css`
- Modify: `tests/server.test.ts`

- [ ] **Step 1: Write failing static-surface assertions**

Update the EvidenceOps server test to require:

```ts
expect(pageHtml).toContain('id="ready-view"');
expect(pageHtml).toContain('id="running-view"');
expect(pageHtml).toContain('id="error-view"');
expect(pageHtml).toContain('id="editor-view"');
expect(pageHtml).toContain('id="cascade-panel"');
expect(pageHtml).toContain('id="experience-announcement"');
expect(pageHtml).toContain("See every AI decision a corrected fact should change.");
expect(pageScript).toContain('from "./experience-state.js"');
expect(pageScript).toContain('from "./evidenceops-client.js"');
expect(pageScript).toContain('from "./workflow-editor.js"');
expect(pageScript).toContain('from "./cascade-renderer.js"');
```

- [ ] **Step 2: Run the server test and verify failure**

Run: `npm test -- tests/server.test.ts`

Expected: FAIL on the new guided surface contract.

- [ ] **Step 3: Build the ready, running, and error hierarchy**

The default visible `#ready-view` contains:

- eyebrow `LIVE EVIDENCE CORRECTION`;
- headline `See every AI decision a corrected fact should change.`;
- the 15% → 10% renewal sample;
- exactly one primary button `#run-live-sample` named **Run live evidence check**;
- secondary button `#open-editor` named **Build your own workflow**;
- a three-item trust strip with the exact labels **Gemini maps**, **MatchFlight validates**, and **Correction retracts**.

`#running-view` contains an ordered stage list with IDs `stage-request`, `stage-mapper`, `stage-validation`, and `stage-revision`. Each item has `data-state="waiting|active|complete"`; only received milestones become complete.

`#error-view` contains `#error-title`, `#error-message`, `#error-operation`, and buttons `#retry-live`, `#edit-after-error`, and `#run-fixture-after-error`. Hide the fixture action unless health reports `fixtureAvailable: true`. No error text says the fixture ran unless the user selected it.

- [ ] **Step 4: Rewrite `evidenceops.js` as a thin controller**

The entry module must:

1. create the editor from a copy of `SAMPLE_WORKFLOW`;
2. inspect health and dispatch `HEALTH_READY` or `HEALTH_UNAVAILABLE`;
3. render the runtime banner as `Vertex AI configured`, `Fixture configured`, or `Live service unavailable`;
4. submit the sample or editor request through `runEvidenceOpsRequest`;
5. update stage items only from received events;
6. dispatch `RUN_COMPLETED`, enable receipt download immediately, and call `renderCascade`;
7. dispatch `CASCADE_FINISHED` after the renderer completes or is skipped;
8. preserve the last request after error;
9. retry live only through `mode: "vertex-ai"`;
10. run the fixture only from the explicit fixture action;
11. set completed provenance from `result.mapper`, including `Vertex AI completed` only for mode `vertex-ai`;
12. keep tokens in the active input element and module memory only.

Use `AbortController` to cancel the prior operation before a new explicit run. Ignore events whose operation ID does not match the current state.

- [ ] **Step 5: Add calm feedback and accessibility behavior**

Use one polite live region:

```html
<p id="experience-announcement" class="sr-only" role="status" aria-live="polite" aria-atomic="true"></p>
```

Announce completed milestones once, focus `#cascade-title` after a completed run, and focus `#error-title` after failure. Set `tabindex="-1"` on both headings. The skip control must be keyboard reachable. Never rely on color alone; every status includes visible text.

Update layout for 1440px, 1024px, 760px, and 390px widths. Preserve the current graphite, blue, orange, red, and green semantic palette; do not add gradients or decorative motion.

- [ ] **Step 6: Run focused tests and a local smoke check**

Run:

```bash
npm test -- tests/server.test.ts tests/evidenceops-browser-modules.test.ts
npm run check
npm run dev:evidenceops
```

Open `http://127.0.0.1:4176/evidenceops/`, verify the fixture-only local runtime is explicitly labeled, run the sample, open the editor, and stop the server. Expected: no console error, no automatic live claim, and the receipt remains downloadable.

- [ ] **Step 7: Commit the integrated guided experience**

```bash
git add web/evidenceops/index.html web/evidenceops/evidenceops.js web/evidenceops/evidenceops.css tests/server.test.ts
git commit -m "feat: guide judges through EvidenceOps proof"
```

---

## Task 9: Add desktop, mobile, recovery, and accessibility acceptance tests

**Files:**

- Add: `playwright.evidenceops.config.ts`
- Add: `tests/browser/evidenceops.spec.ts`
- Modify: `package.json`

- [ ] **Step 1: Add the EvidenceOps Playwright configuration**

Create:

```ts
import { defineConfig, devices } from "@playwright/test";

const localBaseUrl = "http://127.0.0.1:4176/evidenceops/";
const remoteBaseUrl = process.env.MATCHFLIGHT_EVIDENCEOPS_BASE_URL;

export default defineConfig({
  testDir: "./tests/browser",
  testMatch: "evidenceops.spec.ts",
  outputDir: "./artifacts/playwright-evidenceops",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: remoteBaseUrl ?? localBaseUrl,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 5"] } },
  ],
  webServer: remoteBaseUrl
    ? undefined
    : {
        command: "npm run dev:evidenceops",
        url: localBaseUrl,
        reuseExistingServer: !process.env.CI,
        timeout: 20_000,
      },
});
```

Add `"test:browser:evidenceops": "playwright test --config playwright.evidenceops.config.ts"` to `package.json`.

- [ ] **Step 2: Write the failing guided-path browser test**

Route `/health` to a Vertex-configured response and `/api/evidenceops` to a complete NDJSON body derived from a valid sample result. Assert:

```ts
await page.goto("./");
await expect(page.getByText("Vertex AI configured")).toBeVisible();
await page.getByRole("button", { name: "Run live evidence check" }).click();
await expect(page.getByText("Gemini mapping completed")).toBeVisible();
await expect(page.getByText("Graph validation completed")).toBeVisible();
await expect(page.getByText("Source revision applied")).toBeVisible();
await expect(page.getByRole("heading", {
  name: "Every affected decision changes with the source",
})).toBeVisible();
await expect(page.getByText("3 downstream outputs retracted")).toBeVisible();
await expect(page.getByText("Vertex AI completed")).toBeVisible();
await expect(page.getByText("Financial authority").locator(".."))
  .toContainText("None");
```

Capture console errors and assert the array remains empty.

- [ ] **Step 3: Add recovery and no-silent-fallback coverage**

Route the live endpoint to a terminal `run.failed` event and the fixture endpoint to a successful fixture event sequence. Fill or edit one custom field before running. Assert the value survives the error, the fixture endpoint has not been requested, and **Run labeled fixture** is visible only when health enables it. Click that button and assert the request path is exactly `/api/evidenceops/fixture`, the runtime says `Local fixture · deterministic`, and the downloaded/result metadata says mode `fixture`.

- [ ] **Step 4: Add structured editor, keyboard, mobile, and motion coverage**

Test:

- **Build your own workflow** opens a sample-filled editor;
- **Add output** creates a row with kind `agent-output`;
- move-up and move-down controls change request order;
- duplicate IDs show an inline error and make no request;
- keyboard-only controls reach every action;
- reduced motion produces final states without delayed spatial animation;
- **Show final state** completes the cascade immediately;
- both desktop and mobile projects keep the primary CTA, source diff, text cascade, and receipt within the viewport width;
- the accessibility tree has non-empty names for headings, buttons, links, graph image, and cascade list;
- computed visible text contrast meets WCAG AA using the existing luminance helper pattern from `tests/browser/matchflight.spec.ts`.

- [ ] **Step 5: Run browser acceptance and fix only observed failures**

Run:

```bash
npm run test:browser:evidenceops
```

Expected: all desktop and mobile tests PASS with zero console errors.

- [ ] **Step 6: Commit browser acceptance**

```bash
git add playwright.evidenceops.config.ts tests/browser/evidenceops.spec.ts package.json
git commit -m "test: verify the guided EvidenceOps journey"
```

---

## Task 10: Add a fail-closed live deployment verifier and update proof docs

**Files:**

- Add: `scripts/verify-evidenceops-deployment.mjs`
- Add: `tests/evidenceops-deployment-verifier.test.ts`
- Modify: `package.json`
- Modify: `README.md`
- Modify: `docs/xprize/README.md`
- Modify: `docs/xprize/demo-script.md`
- Modify: `docs/xprize/submission-draft.md`

- [ ] **Step 1: Write failing verifier tests with a local fake service**

Import `verifyEvidenceOpsDeployment` from the script. Use a local Node HTTP server to return health and NDJSON fixtures. Assert a valid proof returns:

```ts
expect(proof).toMatchObject({
  formatVersion: "evidenceops-deployment-proof/v1",
  health: {
    mode: "vertex-ai",
    model: "gemini-2.5-flash",
    deploymentRevision: "matchflight-evidenceops-00007-abc",
  },
  run: {
    mapperMode: "vertex-ai",
    retractedOutputCount: 3,
    financialAuthority: false,
    rawCustomerTextLogged: false,
  },
});
expect(JSON.stringify(proof)).not.toContain("Renewal discount");
```

Reject fixture mode, absent revision, missing terminal event, financial authority true, raw customer text logged true, HTTP URLs unless `allowHttpForTest` is passed directly to the exported function, and a result whose mapper mode disagrees with health.

- [ ] **Step 2: Run the verifier test and verify failure**

Run: `npm test -- tests/evidenceops-deployment-verifier.test.ts`

Expected: FAIL because the verifier does not exist.

- [ ] **Step 3: Implement the verifier**

Export:

```js
export async function verifyEvidenceOpsDeployment({
  baseUrl,
  token,
  fetchImpl = fetch,
  allowHttpForTest = false,
}) {}
```

The function must:

1. require HTTPS unless `allowHttpForTest` is true;
2. GET `/health` and require configured `google-vertex-ai`, mode `vertex-ai`, model, region, and deployment revision;
3. POST the committed sanitized sample to `/api/evidenceops` with NDJSON negotiation;
4. validate exact event order and terminal completion;
5. require result mapper mode `vertex-ai`, the three expected retractions, `data_use_only`, financial authority false, and raw customer text logged false;
6. return only sanitized health, model, counts, reason codes, operation ID, run ID, receipt ID, and authority values;
7. reject any serialized proof containing original or corrected source text.

When executed directly, read `MATCHFLIGHT_EVIDENCEOPS_BASE_URL` and optional `MATCHFLIGHT_EVIDENCEOPS_TOKEN`, print formatted JSON to stdout, and exit non-zero on failure. Add:

```json
"verify:evidenceops-deployment": "node scripts/verify-evidenceops-deployment.mjs"
```

- [ ] **Step 4: Align documentation without claiming unproved deployment**

Update docs to state:

- GitHub Pages is the static MatchFlight overview;
- the live Cloud Run URL is added to Devpost only after `npm run verify:evidenceops-deployment` passes;
- the final three-minute recording follows configured runtime → one live sample → completed milestones → correction cascade → receipt → sanitized Cloud Logging;
- fixture evidence is never described as Gemini or Cloud Run proof;
- external users, revenue, expenses, project identity, deployment revision, live URL, and video remain evidence-gated until primary records exist.

Do not replace any evidence-gate marker with an invented value.

- [ ] **Step 5: Run verifier, docs, and claim tests**

Run:

```bash
npm test -- tests/evidenceops-deployment-verifier.test.ts tests/claim-integrity.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 6: Commit verification tooling and docs**

```bash
git add scripts/verify-evidenceops-deployment.mjs tests/evidenceops-deployment-verifier.test.ts package.json README.md docs/xprize/README.md docs/xprize/demo-script.md docs/xprize/submission-draft.md
git commit -m "docs: gate EvidenceOps live deployment proof"
```

---

## Task 11: Run the full local release gate and prepare the deployment handoff

**Files:**

- No production files unless a failing test exposes a focused defect.
- Do not edit evidence ledgers with modeled or local-fixture values.

- [ ] **Step 1: Run the complete deterministic gate**

```bash
npm run check
npm run build
npm test
npm run verify:public
npm run test:browser
npm run test:browser:evidenceops
npm audit --omit=dev
```

Expected: TypeScript check and build PASS; all Vitest and Playwright tests PASS; the static public allowlist remains unchanged; production dependency audit reports zero known vulnerabilities or a concrete finding is resolved before proceeding.

- [ ] **Step 2: Inspect the exact diff and commit sequence**

```bash
git status --short
git diff --check
git log --oneline --decorate -12
```

Expected: no uncommitted implementation files, no whitespace errors, and one focused commit per completed task.

- [ ] **Step 3: Stop at the external deployment gate if identity is absent**

Before running any `gcloud` command, require all of:

```text
MATCHFLIGHT_GCP_PROJECT
MATCHFLIGHT_GCP_REGION
MATCHFLIGHT_RUNTIME_SERVICE_ACCOUNT
MATCHFLIGHT_CLOUD_RUN_SERVICE
```

The project must be purpose-specific to MatchFlight EvidenceOps. If any value is absent or points to an unrelated project, report the local release as ready and request the exact deployment identity. Do not substitute another active Google Cloud project.

- [ ] **Step 4: After explicit deployment authorization, capture primary proof**

Run only after the exact project and identity are approved:

```bash
MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE=true \
  scripts/deploy-evidenceops-cloud-run.sh

matchflight_service_url="$(gcloud run services describe \
  "$MATCHFLIGHT_CLOUD_RUN_SERVICE" \
  --project "$MATCHFLIGHT_GCP_PROJECT" \
  --region "$MATCHFLIGHT_GCP_REGION" \
  --format='value(status.url)')"
test -n "$matchflight_service_url"
mkdir -p artifacts

MATCHFLIGHT_EVIDENCEOPS_BASE_URL="$matchflight_service_url" \
  npm run verify:evidenceops-deployment \
  > artifacts/evidenceops-deployment-proof.json

MATCHFLIGHT_EVIDENCEOPS_BASE_URL="$matchflight_service_url" \
  npm run test:browser:evidenceops
```

Expected: deployment succeeds on the purpose-specific identity; the service URL is read back from the deployed Cloud Run service; the verifier proves live Vertex mode and sanitized authority fields; deployed desktop and mobile tests PASS.

- [ ] **Step 5: Hand off for user review without submitting**

Provide the local test summary, deployed proof path when available, exact Cloud Run revision, live URL, remaining evidence gates, and the fact that Devpost is still a draft. Do not update the Devpost live URL or submit until the user reviews the deployed experience and explicitly authorizes those actions.

---

## Plan completion criteria

- Tasks 1–10 are implemented through fresh task agents with specification review and code-quality review after each task.
- Task 11 local release gates pass.
- The deterministic JSON API remains compatible.
- The guided browser never renders unvalidated model edges or silently selects the fixture.
- The worktree contains no unrelated edits or generated evidence artifacts.
- External deployment remains blocked until the exact purpose-specific Google Cloud identity is available.
- Devpost remains unsubmitted.
