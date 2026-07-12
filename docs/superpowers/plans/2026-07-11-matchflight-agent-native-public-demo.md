# MatchFlight Agent-Native Public Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a public, shell-first MatchFlight proof in which a deterministic source correction retracts every direct and transitive agent conclusion, with a cinematic but strictly derived GitHub Pages experience, a verified 45–60 second recording, and reviewed outreach copy.

**Architecture:** Keep `MatchFlightEngine` as the only domain-state producer. Generate a strict `matchflight-static-demo/v2` contract and public evidence bundle from the committed synthetic fixture, validate that contract independently in Node and the browser, then render four presentation scenes from three immutable engine snapshots. The static browser is an observability surface only; it never resolves a market, invents a reason code, calls a provider, or gains financial authority.

**Tech Stack:** Node.js 22, TypeScript 5.9, Zod 4, Vitest 4, vanilla HTML/CSS/ES modules, Web Crypto SHA-256, Playwright 1.61.1, local Fontsource B612 and IBM Plex Mono assets, GitHub Actions, GitHub Pages, FFmpeg 8.1.

## Global Constraints

- Work in the repository root on the reviewed development branch until publication.
- Preserve unrelated user changes. Inspect `git status --short` before every commit and stage only the files named by that task.
- Leave `src/engine.ts`, `src/retraction.ts`, provider adapters, and market-observation behavior unchanged unless a focused failing test proves a narrow defect.
- Keep every public claim synthetic, provisional, non-authenticating, read-only, and `data_use_only` with `financialAuthority: false`.
- Never add wallet connection, signing, trading, wagering, settlement, receipt verification, custody, payment, POST, or write capability to the static surface.
- Keep `package.json` private. This plan does not publish an npm package.
- Keep Payment Boundary below the fold as a quiet second invariant; do not make it co-equal with MatchFlight and do not link paid services.
- Do not activate TxLINE, use provider credentials, publish licensed live payloads, submit to Superteam, or send outreach.
- The approved design's `npm exec -- matchflight` command is not a truthful unpublished-repository command: it did not resolve the root package's own bin in a clean diagnostic run. Use `npm run matchflight -- replay`, `verify`, or `verify-demo` locally while retaining the existing `bin.matchflight` entry for an installed package.
- Treat scenes 3 and 4 as two views of the same final immutable report. Do not fabricate an engine state in which the correction exists but retraction has not occurred.
- Label all checksums as unkeyed reproducibility checks, never signatures, authenticity proofs, trusted timestamps, source verification, or settlement proofs.

---

## File Map

### Add

- `src/static-demo-contract.ts` — strict v2 public-contract schema, signing, and verification.
- `src/replay-summary.ts` — stable, derived CLI summary formatting.
- `scripts/copy-public-fonts.mjs` — deterministic vendoring of the two local Fontsource families and their licenses.
- `scripts/serve-public.mjs` — GET/HEAD-only nested-path static server for browser acceptance tests.
- `scripts/verify-public-surface.mjs` — exact asset allowlist, symlink, secret, local-path, external-request, and write-capability checks.
- `scripts/record-public-demo.mjs` — deterministic 52-second live-site recording driver.
- `playwright.config.ts` — Chromium browser test configuration mounted at `/matchflight/`.
- `tests/package-contract.test.ts` — package privacy, bin, and script contract.
- `tests/static-demo-integrity.test.ts` — v2 schema, nested report, and semantic checksum tamper tests.
- `tests/cli.test.ts` — repository-local replay and verifier behavior.
- `tests/browser-contract.test.ts` — Node/browser canonicalization parity and fail-closed validation categories.
- `tests/agent-discovery.test.ts` — `llms.txt`, manifest, link, and authority-boundary validation.
- `tests/public-surface.test.ts` — public allowlist and safety scanner behavior.
- `tests/claim-integrity.test.ts` — required synthetic/non-financial claims and forbidden overclaims.
- `tests/browser/matchflight.spec.ts` — desktop, mobile, keyboard, reduced-motion, tamper, accessibility, and network acceptance tests.
- `tests/record-public-demo.test.ts` — storyboard duration and public-URL guard tests.
- `public/contract.js` — browser-side schema and checksum validation without domain decisions.
- `public/llms.txt` — compact agent-readable product, command, artifact, and limitation map.
- `public/.well-known/matchflight-agent.json` — machine-readable shell/file capability contract.
- `public/fonts/B612-Regular.woff2` — bundled cockpit display font.
- `public/fonts/B612-Bold.woff2` — bundled cockpit display font.
- `public/fonts/IBMPlexMono-Regular.woff2` — bundled machine-data font.
- `public/fonts/LICENSE-B612.txt` — B612 license copied from Fontsource package.
- `public/fonts/LICENSE-IBM-Plex-Mono.txt` — IBM Plex Mono license copied from Fontsource package.
- `public/fixtures/correction-goal.ndjson` — exact committed synthetic input copied by the generator.
- `public/artifacts/correction-report.json` — final engine report copied by the generator.
- `public/artifacts/correction-receipt.json` — correction receipt copied by the generator.
- `public/demo-sequence.json.sha256` — exact-byte checksum sidecar for the pretty-printed contract.
- `docs/outreach/2026-07-11-matchflight-andreessen.md` — reviewed-only public reply, DM/email, and technical outreach variants.
- `LICENSE` — MIT license for the public source repository.

### Modify

- `package.json` and `package-lock.json` — exact browser/font dependencies and stable local scripts.
- `src/prediction-resolution.ts` — add a strict runtime schema while preserving projection behavior.
- `src/static-demo.ts` — generate four scenes, explicit lineage, semantic integrity, and the complete public bundle.
- `src/static-demo-cli.ts` — emit the complete public bundle.
- `src/cli.ts` — stable replay summary and `verify-demo` command.
- `src/index.ts` — export contract and summary APIs.
- `tests/static-demo.test.ts` — scene order and active-to-retracted lineage.
- `tests/static-demo-file.test.ts` — byte-identical full bundle generation.
- `public/index.html` — agent-native flight-recorder structure and failure state.
- `public/styles.css` — bundled-font graphite cockpit design, responsive layout, focus, and reduced motion.
- `public/app.js` — validated playback, rendering, graph, controls, and fail-closed behavior.
- `public/health` — static discovery links and authority boundary.
- `.github/workflows/pages.yml` — full verification, nested public staging, browser tests, and Pages deployment.
- `README.md` — shell-first quickstart, architecture, public artifacts, and exact limitations.
- `docs/demo-script.md` — 45–60 second public-build storyboard.
- `docs/contest-evidence.md` — replace stale public/deployment status only after fresh verification.
- `docs/superpowers/specs/2026-07-11-matchflight-agent-native-public-demo-design.md` — correct the unpublished repo-local command from `npm exec` to `npm run`.

### Generated but not committed

- `artifacts/correction-report.json` — local CLI output.
- `artifacts/qa/` — acceptance screenshots and request logs.
- `artifacts/outreach/matchflight-agent-native-demo.webm` — raw Playwright recording.
- `artifacts/outreach/matchflight-agent-native-demo.mp4` — final captioned, silent release asset.

---

## Task 1: Pin the package and local execution contract

**Files:**

- Add: `tests/package-contract.test.ts`
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Write the failing package-contract test**

```ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as {
  private?: boolean;
  bin?: Record<string, string>;
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe("package execution contract", () => {
  it("remains unpublished while exposing installed and repository-local CLIs", () => {
    expect(pkg.private).toBe(true);
    expect(pkg.bin).toEqual({ matchflight: "./dist/cli.js" });
    expect(pkg.scripts?.matchflight).toBe("node dist/cli.js");
  });

  it("pins browser and font build inputs", () => {
    expect(pkg.devDependencies).toMatchObject({
      "@playwright/test": "1.61.1",
      "@fontsource/b612": "5.2.7",
      "@fontsource/ibm-plex-mono": "5.2.7",
    });
  });
});
```

- [ ] **Step 2: Run the test and prove it fails**

Run: `npm test -- tests/package-contract.test.ts`

Expected: FAIL because `scripts.matchflight` and the three pinned dependencies do not exist.

- [ ] **Step 3: Install exact dependencies and add scripts**

Run:

```bash
npm install --save-dev --save-exact \
  @playwright/test@1.61.1 \
  @fontsource/b612@5.2.7 \
  @fontsource/ibm-plex-mono@5.2.7
```

Add these scripts without removing the existing scripts:

```json
{
  "matchflight": "node dist/cli.js",
  "copy:public-fonts": "node scripts/copy-public-fonts.mjs",
  "test:browser": "playwright test",
  "verify:public": "node scripts/verify-public-surface.mjs",
  "record:public-demo": "node scripts/record-public-demo.mjs"
}
```

- [ ] **Step 4: Run the focused test and package audit**

Run:

```bash
npm test -- tests/package-contract.test.ts
npm audit --omit=dev
```

Expected: package test PASS; production dependency audit reports no known vulnerability or a concrete finding is investigated before continuing.

- [ ] **Step 5: Commit only the package contract**

```bash
git add package.json package-lock.json tests/package-contract.test.ts
git commit -m "build: pin MatchFlight public demo toolchain"
```

---

## Task 2: Add strict runtime schemas and semantic integrity

**Files:**

- Add: `src/static-demo-contract.ts`
- Add: `tests/static-demo-integrity.test.ts`
- Modify: `src/prediction-resolution.ts`
- Modify: `src/index.ts`

- [ ] **Step 1: Write failing contract-integrity tests**

The tests must assert all of these concrete cases:

```ts
const sequence = sealStaticDemoSequence(contractBody());
expect(verifyStaticDemoSequence(sequence)).toMatchObject({ valid: true });

const reordered = structuredClone(sequence);
reordered.frames.reverse();
expect(() => StaticDemoSequenceSchema.parse(reordered)).toThrow();

const authorityTamper = structuredClone(sequence) as unknown as {
  authority: { canSign: boolean };
};
authorityTamper.authority.canSign = true;
expect(verifyStaticDemoSequence(authorityTamper)).toMatchObject({ valid: false });

const reportTamper = structuredClone(sequence);
reportTamper.frames[1].report.counts.accepted = 999;
expect(verifyStaticDemoSequence(reportTamper)).toMatchObject({ valid: false });

const checksumTamper = structuredClone(sequence);
checksumTamper.integrity.checksum = "0".repeat(64);
expect(verifyStaticDemoSequence(checksumTamper)).toMatchObject({ valid: false });
```

`contractBody()` must create the same three engine snapshots planned for Task 3 by calling `replay(inputs.slice(0, 2))`, `replay(inputs.slice(0, 5))`, and `replay(inputs)`, using the final report for both last frames. It may build minimal test-only story and lineage values, but every value must be concrete and schema-valid. Also assert that every nested report passes `verifyReport`, unknown top-level fields fail because the schema is strict, the version is exactly `matchflight-static-demo/v2`, and `authenticates` is the literal `false`.

- [ ] **Step 2: Run the integrity test and prove imports or assertions fail**

Run: `npm test -- tests/static-demo-integrity.test.ts`

Expected: FAIL because the v2 contract, runtime projection schema, and verifier do not exist.

- [ ] **Step 3: Replace the projection interface with a behavior-preserving Zod schema**

In `src/prediction-resolution.ts`, import Zod and define the exact runtime boundary before `projectPredictionResolution`:

```ts
import { z } from "zod";
import type { MatchFlightReport } from "./contracts.js";

const NullableNonNegativeInteger = z.number().int().nonnegative().nullable();

export const PredictionResolutionProjectionSchema = z.object({
  formatVersion: z.literal("prediction-resolution/v1"),
  market: z.object({
    marketId: z.string().min(1),
    question: z.string().min(1),
    displayQuestion: z.string().min(1),
    fixtureId: NullableNonNegativeInteger,
    participantId: NullableNonNegativeInteger,
    observedMinute: NullableNonNegativeInteger,
  }).strict(),
  resolution: z.object({
    status: z.enum([
      "WAITING_FOR_EVIDENCE",
      "PROVISIONAL_YES",
      "WITHDRAWN_AFTER_CORRECTION",
    ]),
    provisionalOutcome: z.literal("YES").nullable(),
    finalOutcome: z.null(),
    rationale: z.string().min(1),
  }).strict(),
  evidence: z.object({
    initialSourceIdentity: z.string().min(1).nullable(),
    correctionSourceIdentity: z.string().min(1).nullable(),
    reportFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    proofStatus: z.enum(["not-requested", "shape-valid", "failed"]),
    proofNetwork: z.enum(["mainnet", "devnet", "synthetic"]).nullable(),
    retractedOutputIds: z.array(z.string().min(1)),
  }).strict(),
  source: z.object({
    mode: z.enum(["empty", "synthetic-fixture", "txline-live", "txline-historical"]),
    provider: z.literal("txline"),
    endpoints: z.object({
      stream: z.literal("/api/scores/stream"),
      historical: z.literal("/api/scores/historical/{fixtureId}"),
      proofValidation: z.literal("/api/scores/stat-validation"),
    }).strict(),
  }).strict(),
  authority: z.object({
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
    canTrade: z.literal(false),
    canSign: z.literal(false),
    canSettle: z.literal(false),
    canVerifySettlement: z.literal(false),
  }).strict(),
}).strict();

export type PredictionResolutionProjection = z.infer<
  typeof PredictionResolutionProjectionSchema
>;
```

Add a local `validateProjection(value: PredictionResolutionProjection)` helper that returns `PredictionResolutionProjectionSchema.parse(value)`. At each of the three existing projection branches, change the opening `return {` token to `return validateProjection({` and its matching closing `};` to `});`; do not alter any projection branch or copy.

- [ ] **Step 4: Implement the strict public contract**

Create `src/static-demo-contract.ts` with:

```ts
import { z } from "zod";
import { sha256Json } from "./canonical.js";
import { MatchFlightReportSchema } from "./contracts.js";
import { verifyReport } from "./engine.js";
import { PredictionResolutionProjectionSchema } from "./prediction-resolution.js";

export const STATIC_DEMO_FRAME_ORDER = [
  "AGENT_OBSERVED",
  "AGENT_INFERRED",
  "SOURCE_CORRECTED",
  "MATCHFLIGHT_RETRACTED",
] as const;

const IdentifierSchema = z.string().min(1).max(256);
const AuthorityBoundarySchema = z.object({
  scope: z.literal("data_use_only"),
  financialAuthority: z.literal(false),
  canTrade: z.literal(false),
  canSign: z.literal(false),
  canSettle: z.literal(false),
  canVerifySettlement: z.literal(false),
}).strict();

const StaticDemoFrameSchema = z.object({
  sceneId: z.enum(STATIC_DEMO_FRAME_ORDER),
  story: z.object({
    step: z.number().int().min(1).max(4),
    label: z.string().min(1),
    title: z.string().min(1),
    caption: z.string().min(1),
    announcement: z.string().min(1),
  }).strict(),
  health: z.object({
    status: z.literal("ok"),
    mode: z.literal("static-replay"),
    scope: z.literal("data_use_only"),
    financialAuthority: z.literal(false),
    inputCount: z.number().int().nonnegative(),
    reportFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    replayError: z.null(),
  }).strict(),
  report: MatchFlightReportSchema,
  resolution: PredictionResolutionProjectionSchema,
  lineage: z.object({
    initialSourceIdentity: IdentifierSchema,
    correctionSourceIdentity: IdentifierSchema.nullable(),
    correctionReceiptId: IdentifierSchema.nullable(),
    correctionReasonCodes: z.array(z.string().min(1)),
    sourceEdges: z.array(z.object({
      sourceIdentity: IdentifierSchema,
      outputId: IdentifierSchema,
    }).strict()),
    parentEdges: z.array(z.object({
      parentOutputId: IdentifierSchema,
      outputId: IdentifierSchema,
    }).strict()),
    externalOutputIds: z.array(IdentifierSchema),
    retractedExternalOutputIds: z.array(IdentifierSchema),
  }).strict(),
}).strict();

const StaticDemoSequenceBodyObjectSchema = z.object({
  formatVersion: z.literal("matchflight-static-demo/v2"),
  intervalMs: z.literal(4500),
  synthetic: z.literal(true),
  frameOrder: z.tuple([
    z.literal("AGENT_OBSERVED"),
    z.literal("AGENT_INFERRED"),
    z.literal("SOURCE_CORRECTED"),
    z.literal("MATCHFLIGHT_RETRACTED"),
  ]),
  fixture: z.object({
    href: z.literal("./fixtures/correction-goal.ndjson"),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict(),
  report: z.object({
    href: z.literal("./artifacts/correction-report.json"),
    receiptHref: z.literal("./artifacts/correction-receipt.json"),
  }).strict(),
  authority: AuthorityBoundarySchema,
  frames: z.tuple([
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
    StaticDemoFrameSchema,
  ]),
}).strict();

function validateFrameOrder(
  value: z.infer<typeof StaticDemoSequenceBodyObjectSchema>,
  context: z.RefinementCtx,
): void {
  value.frames.forEach((frame, index) => {
    if (frame.sceneId !== value.frameOrder[index]) {
      context.addIssue({
        code: "custom",
        path: ["frames", index, "sceneId"],
        message: "frame order does not match frameOrder",
      });
    }
  });
}

export const StaticDemoSequenceBodySchema =
  StaticDemoSequenceBodyObjectSchema.superRefine(validateFrameOrder);

export const StaticDemoSequenceSchema = StaticDemoSequenceBodyObjectSchema.extend({
  integrity: z.object({
    algorithm: z.literal("sha256"),
    canonicalization: z.literal("matchflight-canonical-json/v1"),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    authenticates: z.literal(false),
  }).strict(),
}).strict().superRefine(validateFrameOrder);

export type StaticDemoSequenceBody = z.infer<typeof StaticDemoSequenceBodySchema>;
export type StaticDemoSequence = z.infer<typeof StaticDemoSequenceSchema>;

export function sealStaticDemoSequence(
  input: StaticDemoSequenceBody,
): StaticDemoSequence {
  const body = StaticDemoSequenceBodySchema.parse(input);
  return StaticDemoSequenceSchema.parse({
    ...body,
    integrity: {
      algorithm: "sha256",
      canonicalization: "matchflight-canonical-json/v1",
      checksum: sha256Json(body),
      authenticates: false,
    },
  });
}

export function verifyStaticDemoSequence(input: unknown): {
  valid: boolean;
  expectedChecksum: string;
  actualChecksum: string;
} {
  const parsed = StaticDemoSequenceSchema.safeParse(input);
  if (!parsed.success) {
    const actualChecksum = typeof input === "object" && input !== null &&
      "integrity" in input && typeof input.integrity === "object" &&
      input.integrity !== null && "checksum" in input.integrity &&
      typeof input.integrity.checksum === "string"
      ? input.integrity.checksum
      : "";
    return { valid: false, expectedChecksum: "", actualChecksum };
  }
  const sequence = parsed.data;
  const { integrity, ...body } = sequence;
  const expectedChecksum = sha256Json(body);
  const nestedReportsValid = sequence.frames.every(
    (frame) => verifyReport(frame.report).valid,
  );
  return {
    valid: nestedReportsValid && expectedChecksum === integrity.checksum,
    expectedChecksum,
    actualChecksum: integrity.checksum,
  };
}
```

- [ ] **Step 5: Export the new APIs and run the focused tests**

Add to `src/index.ts`:

```ts
export * from "./static-demo-contract.js";
```

Run:

```bash
npm test -- tests/prediction-resolution.test.ts tests/static-demo-integrity.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 6: Commit the runtime contract**

```bash
git add src/prediction-resolution.ts src/static-demo-contract.ts src/index.ts tests/static-demo-integrity.test.ts
git commit -m "feat: define verified MatchFlight demo contract"
```

---

## Task 3: Generate the four-scene public evidence bundle

**Files:**

- Modify: `src/static-demo.ts`
- Modify: `src/static-demo-cli.ts`
- Modify: `tests/static-demo.test.ts`
- Modify: `tests/static-demo-file.test.ts`
- Generate: `public/demo-sequence.json`
- Add generated files under `public/artifacts/` and `public/fixtures/`
- Add: `public/demo-sequence.json.sha256`

- [ ] **Step 1: Replace the old frame expectations with the approved four scenes**

The focused test must assert:

```ts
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
```

Update the file test to generate two temporary directories and compare the bytes of exactly these paths:

```ts
const generatedPaths = [
  "demo-sequence.json",
  "demo-sequence.json.sha256",
  "fixtures/correction-goal.ndjson",
  "artifacts/correction-report.json",
  "artifacts/correction-receipt.json",
] as const;
```

- [ ] **Step 2: Run both tests and prove the v1 generator fails**

Run: `npm test -- tests/static-demo.test.ts tests/static-demo-file.test.ts`

Expected: FAIL on format version, frame identities/counts, integrity, and missing bundle files.

- [ ] **Step 3: Rebuild `buildStaticDemoSequence` around three engine snapshots**

Use the following deterministic checkpoints:

```ts
const observedReport = replay(inputs.slice(0, goalInputCount));
const inferredReport = replay(inputs.slice(0, correctionInputCount - 1));
const correctedReport = replay(inputs.slice(0, correctionInputCount));
```

Find `goalInputCount` as the first prefix that projects `PROVISIONAL_YES`. Find `correctionInputCount` as the first prefix that projects `WITHDRAWN_AFTER_CORRECTION`. Reject inputs that do not include exactly three external outputs before correction. Never hardcode source or receipt hashes.

Generate scene copy exactly:

```ts
const stories = {
  AGENT_OBSERVED: {
    step: 1,
    label: "Agent observed",
    title: "A revision-specific source event enters persistent state.",
    caption: "Synthetic TxLINE-shaped evidence supports an apparent goal observation.",
    announcement: "Scene 1 of 4. Agent observed provisional source evidence.",
  },
  AGENT_INFERRED: {
    step: 2,
    label: "Agent inferred",
    title: "Three agent conclusions now depend on that evidence.",
    caption: "Two direct outputs and one transitive rollup remain provisional and inspectable.",
    announcement: "Scene 2 of 4. Three dependent agent outputs are active.",
  },
  SOURCE_CORRECTED: {
    step: 3,
    label: "Source corrected",
    title: "The source amends the apparent goal without rewriting history.",
    caption: "The correction names the superseded revision and emits AMEND_TARGET_FOUND.",
    announcement: "Scene 3 of 4. The source corrected the provisional goal evidence.",
  },
  MATCHFLIGHT_RETRACTED: {
    step: 4,
    label: "MatchFlight retracted",
    title: "Every direct and transitive conclusion is withdrawn.",
    caption: "The invalidation lineage survives; the dependent conclusions do not.",
    announcement: "Scene 4 of 4. Three dependent agent outputs were retracted.",
  },
} as const;
```

Derive source edges from `output.dependencies` and parent edges from `output.parentOutputIds`. Sort every generated ID and edge lexicographically before sealing the sequence.

- [ ] **Step 4: Add `writeStaticDemoBundle`**

The bundle writer must:

1. parse the input NDJSON;
2. seal the v2 sequence;
3. pretty-print it with two spaces and one trailing newline;
4. hash those exact bytes for `demo-sequence.json.sha256`;
5. pretty-print the final report and correction receipt;
6. copy the exact synthetic fixture with one trailing newline;
7. create only the required output directories.

The exact sidecar must match `/^[a-f0-9]{64}  demo-sequence\.json\n$/`.

Change `src/static-demo-cli.ts` to call:

```ts
await writeStaticDemoBundle(inputPath, resolve("public"));
console.log("Generated deterministic MatchFlight public bundle in public/");
```

- [ ] **Step 5: Regenerate twice and verify byte identity**

Run:

```bash
npm run generate:static-demo
npm test -- tests/static-demo.test.ts tests/static-demo-file.test.ts tests/static-demo-integrity.test.ts
npm run generate:static-demo
git diff --exit-code -- public/demo-sequence.json public/demo-sequence.json.sha256 public/artifacts public/fixtures
```

Expected: tests PASS and the second generation produces no diff.

- [ ] **Step 6: Commit the deterministic bundle**

```bash
git add src/static-demo.ts src/static-demo-cli.ts tests/static-demo.test.ts tests/static-demo-file.test.ts \
  public/demo-sequence.json public/demo-sequence.json.sha256 public/artifacts public/fixtures
git commit -m "feat: generate immutable MatchFlight flight recorder"
```

---

## Task 4: Make the shell/file interface the canonical product surface

**Files:**

- Add: `src/replay-summary.ts`
- Add: `tests/cli.test.ts`
- Modify: `src/cli.ts`
- Modify: `src/index.ts`
- Modify: `package.json`

- [ ] **Step 1: Write failing CLI tests**

Spawn `node --import tsx src/cli.ts` in a temporary directory and assert the correction replay prints exactly these first two lines:

```text
PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION
3 dependent agent outputs retracted
```

Also assert:

- the report path is repository-relative and contains no `/Users/` prefix;
- `verify --report` succeeds on the generated report and fails after a count is tampered;
- `verify-demo --sequence public/demo-sequence.json` succeeds;
- `verify-demo` exits nonzero after its semantic checksum is tampered;
- usage includes `replay`, `verify`, and `verify-demo`.

- [ ] **Step 2: Run the CLI test and prove it fails**

Run: `npm test -- tests/cli.test.ts`

Expected: FAIL because replay still prints the old JSON summary and `verify-demo` does not exist.

- [ ] **Step 3: Add a pure replay summary**

Create `src/replay-summary.ts`:

```ts
import type { MatchFlightReport } from "./contracts.js";
import { projectPredictionResolution } from "./prediction-resolution.js";

export interface ReplaySummary {
  resolutionPath: string;
  retractedAgentOutputCount: number;
  reportFingerprint: string;
  output: string;
}

export function createReplaySummary(
  report: MatchFlightReport,
  output: string,
): ReplaySummary {
  const projection = projectPredictionResolution(report);
  const status = projection.resolution.status;
  return {
    resolutionPath: status === "WITHDRAWN_AFTER_CORRECTION"
      ? "PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION"
      : status,
    retractedAgentOutputCount: report.outputs.filter(
      (candidate) => candidate.origin === "external-agent" && candidate.status === "retracted",
    ).length,
    reportFingerprint: report.reportFingerprint,
    output,
  };
}

export function formatReplaySummary(summary: ReplaySummary): string {
  const noun = summary.retractedAgentOutputCount === 1 ? "output" : "outputs";
  return [
    summary.resolutionPath,
    `${summary.retractedAgentOutputCount} dependent agent ${noun} retracted`,
    `reportFingerprint ${summary.reportFingerprint}`,
    `output ${summary.output}`,
  ].join("\n");
}
```

- [ ] **Step 4: Wire replay and `verify-demo` without weakening report verification**

Use `relative(process.cwd(), resolve(output)) || basename(resolve(output))` for stable output paths. For `verify-demo`, read JSON, call `verifyStaticDemoSequence`, print its JSON result, and set exit code 1 when invalid. Catch Zod/schema errors through the existing top-level error path.

Add to `src/index.ts`:

```ts
export * from "./replay-summary.js";
```

- [ ] **Step 5: Verify the exact repository-local command**

Run:

```bash
npm run build
npm run matchflight -- replay \
  --input fixtures/correction-goal.ndjson \
  --output artifacts/correction-report.json
npm run matchflight -- verify --report artifacts/correction-report.json
npm run matchflight -- verify-demo --sequence public/demo-sequence.json
```

Expected: the first command starts with the exact two required lines; both verifiers report `valid: true`.

- [ ] **Step 6: Run focused and regression tests**

Run:

```bash
npm test -- tests/cli.test.ts tests/engine.test.ts tests/prediction-resolution.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 7: Commit the agent-native command surface**

```bash
git add src/replay-summary.ts src/cli.ts src/index.ts tests/cli.test.ts package.json package-lock.json
git commit -m "feat: expose shell-first MatchFlight replay"
```

---

## Task 5: Add local fonts and agent-discovery artifacts

**Files:**

- Add: `scripts/copy-public-fonts.mjs`
- Add: `tests/agent-discovery.test.ts`
- Add: `public/llms.txt`
- Add: `public/.well-known/matchflight-agent.json`
- Add: `public/fonts/*`
- Add: `LICENSE`
- Modify: `public/health`

- [ ] **Step 1: Write failing discovery and font tests**

Validate that the machine manifest is strict JSON and contains exactly:

```json
{
  "schemaVersion": "matchflight-agent/v1",
  "name": "Sentinel MatchFlight",
  "description": "Deterministic evidence-lineage flight recorder for autonomous decisions",
  "homepage": "https://terminallylazy.github.io/matchflight/",
  "repository": "https://github.com/TerminallyLazy/matchflight",
  "interfaces": {
    "shell": {
      "runtime": "node>=22",
      "command": "npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json",
      "inputMediaType": "application/x-ndjson",
      "outputMediaType": "application/json",
      "outputFormatVersion": "matchflight-report/v1"
    },
    "staticReplay": {
      "contract": "https://terminallylazy.github.io/matchflight/demo-sequence.json",
      "formatVersion": "matchflight-static-demo/v2"
    }
  },
  "authority": {
    "scope": "data_use_only",
    "financialAuthority": false,
    "canTrade": false,
    "canSign": false,
    "canSettle": false,
    "canVerifySettlement": false
  },
  "claims": {
    "syntheticDemo": true,
    "officialResult": false,
    "liveTxlineVerified": false,
    "checksumAuthenticatesSource": false
  }
}
```

Assert every URL returns or maps to a committed public artifact, `llms.txt` names the raw fixture and report, no discovery file contains a credential placeholder or local absolute path, and each `.woff2` starts with the four-byte `wOF2` magic value.

- [ ] **Step 2: Run the test and prove the artifacts are missing**

Run: `npm test -- tests/agent-discovery.test.ts`

Expected: FAIL on missing manifest, `llms.txt`, and font files.

- [ ] **Step 3: Add deterministic font copying**

Create `scripts/copy-public-fonts.mjs` using `copyFile`, `mkdir`, and these exact source/destination pairs:

```js
const files = [
  ["node_modules/@fontsource/b612/files/b612-latin-400-normal.woff2", "public/fonts/B612-Regular.woff2"],
  ["node_modules/@fontsource/b612/files/b612-latin-700-normal.woff2", "public/fonts/B612-Bold.woff2"],
  ["node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "public/fonts/IBMPlexMono-Regular.woff2"],
  ["node_modules/@fontsource/b612/LICENSE", "public/fonts/LICENSE-B612.txt"],
  ["node_modules/@fontsource/ibm-plex-mono/LICENSE", "public/fonts/LICENSE-IBM-Plex-Mono.txt"],
];
```

Reject a missing source file and overwrite destinations atomically through a temporary file plus `rename`.

- [ ] **Step 4: Add the discovery documents and health contract**

`public/llms.txt` must contain these sections in this order:

```text
# Sentinel MatchFlight

> A deterministic, shell-first evidence-lineage flight recorder for autonomous decisions.

## Run locally

npm ci
npm run build
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
npm run matchflight -- verify --report artifacts/correction-report.json

## Public machine artifacts

- Agent contract: ./.well-known/matchflight-agent.json
- Static replay: ./demo-sequence.json
- Synthetic fixture: ./fixtures/correction-goal.ndjson
- Derived report: ./artifacts/correction-report.json
- Correction receipt: ./artifacts/correction-receipt.json

## Boundary

The public demo is synthetic and data-use-only. MatchFlight does not wager, trade, sign, settle, hold custody, verify settlement, authenticate a source, or assert an official result. Its SHA-256 values are unkeyed reproducibility checks, not signatures.
```

Set `public/health` to one compact JSON line with `status`, `mode`, `scope`, `financialAuthority`, `staticDemo`, `agentManifest`, and `llms`.

- [ ] **Step 5: Add the MIT license and copy fonts**

Use the standard MIT license with `Copyright (c) 2026 TerminallyLazy`, then run:

```bash
npm run copy:public-fonts
npm test -- tests/agent-discovery.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit discovery and local presentation assets**

```bash
git add LICENSE scripts/copy-public-fonts.mjs tests/agent-discovery.test.ts \
  public/llms.txt public/.well-known public/fonts public/health
git commit -m "feat: publish MatchFlight agent discovery contract"
```

---

## Task 6: Build the semantic flight-recorder document

**Files:**

- Modify: `public/index.html`
- Add: `tests/claim-integrity.test.ts`

- [ ] **Step 1: Write failing claim and landmark tests**

Read `public/index.html`, `public/llms.txt`, the manifest, and later outreach copy as text. Assert the public page contains:

- `AGENT-NATIVE EVIDENCE INFRASTRUCTURE`;
- `Flight recorder for autonomous decisions`;
- `Portable state is not valid state.`;
- `Synthetic TxLINE-shaped replay`;
- `Unkeyed reproducibility checksum`;
- persistent no-trade, no-sign, no-settle, no-custody, and no-financial-authority copy;
- controls named Pause, Previous, Next, and Replay;
- an initially hidden `Evidence sequence unavailable` region;
- links to the fixture, report, correction receipt, `llms.txt`, manifest, and repository.

Reject the phrases `official result`, `cryptographically verified`, `settlement proof`, and `safe to trade` unless immediately negated in boundary copy.

- [ ] **Step 2: Run the test and prove the legacy page fails**

Run: `npm test -- tests/claim-integrity.test.ts`

Expected: FAIL on the new hierarchy, four controls, raw artifacts, and failure region.

- [ ] **Step 3: Replace the page with the approved landmark structure**

Use this exact top-level order:

```html
<header class="site-header">
  <a class="brand" href="./" aria-label="Sentinel MatchFlight home">Sentinel <strong>MatchFlight</strong></a>
  <p class="runtime"><span aria-hidden="true"></span><span id="runtime-mode">Validating deterministic contract</span></p>
  <a href="https://github.com/TerminallyLazy/matchflight">View source</a>
</header>
<main>
  <section class="hero" aria-labelledby="hero-title">
    <p class="eyebrow">AGENT-NATIVE EVIDENCE INFRASTRUCTURE</p>
    <p class="product-role">Flight recorder for autonomous decisions</p>
    <h1 id="hero-title">Portable state is not valid state.</h1>
    <p>When reality changes, MatchFlight identifies every conclusion that must change with it.</p>
    <div class="shell-command" aria-label="Repository-local replay command">
      <span>shell / files / deterministic receipt</span>
      <code>npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json</code>
    </div>
  </section>
  <section id="flight-recorder" class="flight-recorder" aria-labelledby="recorder-title" data-contract-state="loading">
    <header>
      <p class="eyebrow">Synthetic TxLINE-shaped replay</p>
      <h2 id="recorder-title">Evidence correction in four immutable scenes</h2>
    </header>
    <ol id="phase-rail" aria-label="Flight recorder scenes">
      <li data-scene-id="AGENT_OBSERVED"><span>01</span>Agent observed</li>
      <li data-scene-id="AGENT_INFERRED"><span>02</span>Agent inferred</li>
      <li data-scene-id="SOURCE_CORRECTED"><span>03</span>Source corrected</li>
      <li data-scene-id="MATCHFLIGHT_RETRACTED"><span>04</span>MatchFlight retracted</li>
    </ol>
    <article class="story-panel">
      <p id="story-label">Validating scene</p>
      <h3 id="story-title">Evidence sequence loading</h3>
      <p id="story-caption">Playback begins only after the complete public contract verifies.</p>
    </article>
    <figure class="dependency-trace">
      <svg id="dependency-graph" role="img" aria-labelledby="graph-title graph-description" viewBox="0 0 960 420">
        <title id="graph-title">Agent evidence dependency trace</title>
        <desc id="graph-description">Revision-specific source evidence connected to direct and transitive agent outputs.</desc>
        <g id="graph-layer"></g>
      </svg>
      <figcaption>Every visible edge comes from the generated contract.</figcaption>
    </figure>
    <ol id="dependency-list" aria-label="Text evidence dependency trace"></ol>
    <div id="evidence-rail" aria-label="Visible source evidence"></div>
    <ul id="reason-codes" aria-label="Evidence reason codes"></ul>
    <p id="state-announcement" class="visually-hidden" aria-live="polite" aria-atomic="true"></p>
    <div class="recorder-controls" aria-label="Flight recorder controls">
      <button id="pause-control" type="button" aria-pressed="false">Pause</button>
      <button id="previous-control" type="button">Previous</button>
      <button id="next-control" type="button">Next</button>
      <button id="replay-control" type="button">Replay</button>
      <progress id="scene-progress" max="4" value="1">Scene 1 of 4</progress>
    </div>
  </section>
  <section class="receipt-inspector" aria-labelledby="receipt-title">
    <p class="eyebrow">Machine evidence</p>
    <h2 id="receipt-title">Receipt inspector</h2>
    <p id="sequence-checksum">Unkeyed reproducibility checksum · validating</p>
    <details id="receipt-details">
      <summary>Inspect selected immutable frame</summary>
      <pre id="raw-frame"><code>Frame available after contract validation.</code></pre>
    </details>
    <nav aria-label="Raw public artifacts">
      <a href="./demo-sequence.json">Static replay contract</a>
      <a href="./fixtures/correction-goal.ndjson">Synthetic fixture</a>
      <a href="./artifacts/correction-report.json">Derived report</a>
      <a href="./artifacts/correction-receipt.json">Correction receipt</a>
      <a href="./llms.txt">llms.txt</a>
      <a href="./.well-known/matchflight-agent.json">Agent contract</a>
    </nav>
  </section>
  <aside class="authority-strip" aria-label="Authority boundary">
    <strong>Evidence and data use only.</strong>
    <span>No wagering.</span><span>No trading.</span><span>No signing.</span>
    <span>No settlement.</span><span>No custody.</span><span>No financial authority.</span>
  </aside>
  <section class="second-invariant" aria-labelledby="second-invariant-title">
    <p class="eyebrow">A second outside-the-model invariant</p>
    <h2 id="second-invariant-title">Constrain authority before action; preserve evidence validity after observation.</h2>
    <p>Sentinel Payment Boundary is a separate local, read-only preflight for declared payment metadata before delegated wallet authority is considered.</p>
    <a href="https://terminallylazy.github.io/sentinel-recovery-support/">Inspect the pre-action boundary</a>
  </section>
  <section id="evidence-failure" class="failure-state" aria-labelledby="failure-title" hidden>
    <p class="eyebrow">Fail closed</p>
    <h2 id="failure-title">Evidence sequence unavailable</h2>
    <p id="failure-category">The public contract did not validate.</p>
    <a href="./demo-sequence.json">Inspect the raw contract</a>
    <code>npm run generate:static-demo</code>
  </section>
</main>
<footer>
  <p>Synthetic evidence only. SHA-256 values are unkeyed reproducibility checks, not signatures, source authentication, or settlement proof.</p>
</footer>
```

Inside `#flight-recorder`, include:

- a four-item ordered phase rail with `data-scene-id` values matching the contract;
- `#story-label`, `#story-title`, and `#story-caption`;
- an SVG `#dependency-graph` with an accessible title and description;
- a parallel `#dependency-list` so color and SVG geometry are never the sole signal;
- `#evidence-rail`, `#reason-codes`, and `#state-announcement` with `aria-live="polite"`;
- buttons `#pause-control`, `#previous-control`, `#next-control`, and `#replay-control` in that DOM order;
- a progress element with max 4.

The shell panel must use the truthful command:

```text
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
```

The Payment Boundary paragraph must say only that a separate local, read-only preflight can constrain declared payment metadata before delegated wallet authority is considered. Link to `https://terminallylazy.github.io/sentinel-recovery-support/`, not its services anchor or Registry record.

- [ ] **Step 4: Run the focused markup tests**

Run: `npm test -- tests/claim-integrity.test.ts tests/agent-discovery.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit the semantic document before styling**

```bash
git add public/index.html tests/claim-integrity.test.ts
git commit -m "feat: structure the MatchFlight flight recorder"
```

---

## Task 7: Make browser validation independently fail closed

**Files:**

- Add: `public/contract.js`
- Add: `tests/browser-contract.test.ts`

- [ ] **Step 1: Write browser-contract parity and failure tests**

Import `validateDemoSequence` from `public/contract.js` in Vitest. Validate the committed contract, then assert exact error codes for:

```text
UNSUPPORTED_VERSION
FRAME_ORDER_INVALID
REQUIRED_FIELD_MISSING
IDENTIFIER_INVALID
AUTHORITY_BOUNDARY_INVALID
NESTED_REPORT_INVALID
CHECKSUM_MISMATCH
```

Assert browser canonicalization produces the same checksum as `sha256Json(sequenceWithoutIntegrity)` and rejects non-finite numbers.

- [ ] **Step 2: Run the test and prove the module is missing**

Run: `npm test -- tests/browser-contract.test.ts`

Expected: FAIL on module import.

- [ ] **Step 3: Implement canonicalization and Web Crypto SHA-256**

`public/contract.js` must export:

```js
export class DemoContractError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "DemoContractError";
    this.code = code;
  }
}

export function canonicalJson(value) {
  function normalize(candidate) {
    if (candidate === null || typeof candidate === "string" || typeof candidate === "boolean") return candidate;
    if (typeof candidate === "number") {
      if (!Number.isFinite(candidate)) throw new TypeError("Canonical JSON cannot encode non-finite numbers");
      return candidate;
    }
    if (Array.isArray(candidate)) return candidate.map(normalize);
    if (typeof candidate === "object") {
      return Object.fromEntries(
        Object.keys(candidate).sort().flatMap((key) =>
          candidate[key] === undefined ? [] : [[key, normalize(candidate[key])]],
        ),
      );
    }
    throw new TypeError(`Canonical JSON cannot encode ${typeof candidate}`);
  }
  return JSON.stringify(normalize(value));
}

export async function sha256Text(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
```

Then implement `validateDemoSequence(input)` as structural validation only. It must check exact version/order, four unique scene IDs, required non-empty identifiers, all authority literals at sequence/frame/report/resolution levels, report fingerprint equality across health/resolution/report, each nested report's own canonical fingerprint, and finally the outer semantic checksum. It returns the validated object and never derives a resolution state.

- [ ] **Step 4: Run parity and tamper tests**

Run:

```bash
npm test -- tests/browser-contract.test.ts tests/static-demo-integrity.test.ts
npm run check
```

Expected: PASS.

- [ ] **Step 5: Commit the fail-closed validator**

```bash
git add public/contract.js tests/browser-contract.test.ts
git commit -m "feat: validate MatchFlight evidence in the browser"
```

---

## Task 8: Implement the cinematic, accessible browser experience

**Files:**

- Add: `playwright.config.ts`
- Add: `scripts/serve-public.mjs`
- Add: `tests/browser/matchflight.spec.ts`
- Modify: `public/app.js`
- Modify: `public/styles.css`

- [ ] **Step 1: Add a GET/HEAD-only nested-path test server**

Mount `public/` at `http://127.0.0.1:4175/matchflight/`. Normalize and decode request paths, reject traversal, serve only files under `public`, map `/matchflight/` to `index.html`, set explicit content types for HTML, JS, CSS, JSON, NDJSON, TXT, WOFF2, and SHA256, return 405 for non-GET/HEAD, and disable caching.

Configure Playwright with one Chromium project, `baseURL` at the nested path, retries 0 locally/2 in CI, trace on first retry, screenshot only on failure, and this web server command.

- [ ] **Step 2: Write the failing browser acceptance suite**

The suite must assert:

1. At 1440×900, the opening headline, product role, shell command, and first recorder state are visible without scrolling.
2. Manual Next reaches the exact order and final three retracted external IDs.
3. Previous returns one scene; Replay returns to scene 1; Pause freezes the scene longer than 4500 ms.
4. ArrowRight/ArrowLeft work when focus is inside the recorder and ordinary button Tab/Enter behavior remains intact.
5. At 390×844, `document.documentElement.scrollWidth === document.documentElement.clientWidth` and the causal list remains readable.
6. With reduced motion, `document.documentElement.dataset.motion === "reduced"`, transitions are disabled, and every announcement still changes.
7. A routed checksum tamper exposes `Evidence sequence unavailable`, includes `CHECKSUM_MISMATCH`, and never marks any phase active.
8. A routed `financialAuthority: true` tamper fails with `AUTHORITY_BOUNDARY_INVALID`.
9. Every automatic request has origin `http://127.0.0.1:4175`; links are not fetched until explicitly selected.
10. The accessibility tree exposes one H1, named buttons, a named graph, a parallel dependency list, and no empty accessible names.
11. A computed contrast helper confirms every visible text/background pair tested in the hero, recorder, controls, authority strip, and failure state meets 4.5:1 for normal text or 3:1 for large text.
12. The polite live region emits exactly one announcement per scene transition and none while a paused scene remains unchanged.

- [ ] **Step 3: Run Playwright and prove the legacy app fails**

Run:

```bash
npx playwright install chromium
npm run test:browser
```

Expected: FAIL on v2 validation, new DOM IDs, four controls, graphics, and styling assertions.

- [ ] **Step 4: Rebuild `public/app.js` as a four-scene controller**

Import `validateDemoSequence` and `DemoContractError` from `./contract.js`. Maintain only:

```js
const state = {
  sequence: null,
  index: 0,
  timer: null,
  paused: false,
  reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
};
```

Startup must:

1. set the root `data-motion` value;
2. fetch only `./health` and `./demo-sequence.json`;
3. require health to say static replay, data-use-only, and false financial authority;
4. await `validateDemoSequence`;
5. render scene 0;
6. start autoplay only after validation succeeds.

Rendering must use `sceneId` as the identity, not `reportFingerprint`, because scenes 3 and 4 intentionally share a report. Build SVG nodes/edges exclusively from `frame.lineage`; do not infer correction targets or output status. Render the raw selected frame with `JSON.stringify(frame, null, 2)` and display the outer checksum as `Unkeyed reproducibility checksum · SHA-256`.

On failure, stop timers, hide the recorder, reveal the failure region, show the exact validation category, retain safe links to the raw contract and regeneration command, and present no provisional/final result.

- [ ] **Step 5: Rebuild `public/styles.css` around local cockpit assets**

Define local fonts first:

```css
@font-face {
  font-family: "B612";
  src: url("./fonts/B612-Regular.woff2") format("woff2");
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: "B612";
  src: url("./fonts/B612-Bold.woff2") format("woff2");
  font-weight: 700;
  font-display: swap;
}
@font-face {
  font-family: "IBM Plex Mono";
  src: url("./fonts/IBMPlexMono-Regular.woff2") format("woff2");
  font-weight: 400;
  font-display: swap;
}
```

Use this palette and no purple:

```css
:root {
  color-scheme: dark;
  --graphite-950: #080a0c;
  --graphite-900: #0e1216;
  --graphite-800: #171d22;
  --line: #2a333b;
  --text: #f3f0e8;
  --muted: #a7b0b7;
  --evidence: #61b8ff;
  --safety: #ff9d2e;
  --retraction: #ff4d57;
  --success: #75d6ae;
  --focus: #ffe08a;
}
```

Create a restrained grid/grain with CSS backgrounds only. Reserve red exclusively for invalidation, correction, retraction, and failure. Add text/icon/status labels so color is never the only signal. Guarantee 44px controls, visible 3px focus, AA contrast, a no-overflow mobile breakpoint, and `prefers-reduced-motion` rules that remove transforms, animation, smooth scrolling, and long transitions.

- [ ] **Step 6: Run browser, unit, and visual inspection gates**

Run:

```bash
npm run test:browser
npm test
npm run check
mkdir -p artifacts/qa
npx playwright screenshot --device="Desktop Chrome" \
  http://127.0.0.1:4175/matchflight/ artifacts/qa/matchflight-desktop.png
```

Start `node scripts/serve-public.mjs` in a separate process for the screenshot command. Inspect the resulting PNG with the image viewer. Repeat at 390×844 through the Playwright suite's screenshot attachment if any text overlaps, truncates, or loses causal order.

Expected: all automated gates PASS and the inspected image matches the approved graphite/orange/blue/red flight-recorder direction.

- [ ] **Step 7: Commit the public experience**

```bash
git add playwright.config.ts scripts/serve-public.mjs tests/browser/matchflight.spec.ts \
  public/app.js public/styles.css
git commit -m "feat: launch the MatchFlight agent flight recorder"
```

---

## Task 9: Lock the public surface and Pages workflow

**Files:**

- Add: `scripts/verify-public-surface.mjs`
- Add: `tests/public-surface.test.ts`
- Modify: `.github/workflows/pages.yml`
- Modify: `package.json`
- Modify: `package-lock.json`

- [ ] **Step 1: Write failing public-surface tests**

The verifier's exact allowlist is:

```text
.nojekyll
.well-known/matchflight-agent.json
app.js
artifacts/correction-receipt.json
artifacts/correction-report.json
contract.js
demo-sequence.json
demo-sequence.json.sha256
fixtures/correction-goal.ndjson
fonts/B612-Bold.woff2
fonts/B612-Regular.woff2
fonts/IBMPlexMono-Regular.woff2
fonts/LICENSE-B612.txt
fonts/LICENSE-IBM-Plex-Mono.txt
health
index.html
llms.txt
styles.css
```

Test one temporary valid tree and individual failures for an extra file, symlink, `/Users/` path, `TXLINE_API_TOKEN`, `MATCHFLIGHT_WRITE_TOKEN`, non-self `fetch(` URL, and `POST|PUT|PATCH|DELETE` method declaration.

- [ ] **Step 2: Run the verifier test and prove it fails**

Run: `npm test -- tests/public-surface.test.ts`

Expected: FAIL because the verifier module is absent.

- [ ] **Step 3: Implement the reusable surface verifier**

Export `verifyPublicSurface(root)` from `scripts/verify-public-surface.mjs`; when run directly, verify `public/` and print the sorted allowlist. Walk recursively with `lstat`, reject all symlinks and non-files, compare the exact POSIX-relative allowlist, scan text assets only, and never print secret values.

- [ ] **Step 4: Replace ad hoc workflow staging with verified recursive staging**

The build job order must be:

```yaml
- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 22
    cache: npm
- run: npm ci
- run: npx playwright install --with-deps chromium
- run: npm run copy:public-fonts
- run: npm run check
- run: npm test
- run: npm run build
- run: npm run generate:static-demo
- run: npm run matchflight -- verify-demo --sequence public/demo-sequence.json
- run: npm run verify:public
- run: npm run test:browser
- name: Verify committed public bundle is current
  run: git diff --exit-code -- public package-lock.json
- name: Stage verified public-only Pages artifact
  run: |
    mkdir -p _site
    cp -R public/. _site/
    test -z "$(find _site -type l -print -quit)"
- uses: actions/configure-pages@v5
- uses: actions/upload-pages-artifact@v4
  with:
    path: _site
```

Keep the existing least-privilege deploy job.

- [ ] **Step 5: Run the complete local release gate**

Run:

```bash
npm run copy:public-fonts
npm run check
npm test
npm run build
npm run generate:static-demo
npm run matchflight -- verify-demo --sequence public/demo-sequence.json
npm run verify:public
npm run test:browser
git diff --check
git diff --exit-code -- public package-lock.json
```

Expected: every command PASS with no generated diff.

- [ ] **Step 6: Commit workflow and safety gates**

```bash
git add scripts/verify-public-surface.mjs tests/public-surface.test.ts \
  .github/workflows/pages.yml package.json package-lock.json
git commit -m "ci: gate the MatchFlight public surface"
```

---

## Task 10: Make the repository and outreach package agent-first

**Files:**

- Modify: `README.md`
- Modify: `docs/demo-script.md`
- Modify: `docs/contest-evidence.md`
- Modify: `docs/superpowers/specs/2026-07-11-matchflight-agent-native-public-demo-design.md`
- Add: `docs/outreach/2026-07-11-matchflight-andreessen.md`
- Modify: `tests/claim-integrity.test.ts`

- [ ] **Step 1: Extend claim tests to documentation and outreach**

Assert README starts with the shell/file product, names the public demo and machine manifest, uses `npm run matchflight --`, and explicitly says no npm publication. Assert outreach discloses Mira as Sentinel Recovery's AI representative, contains one architectural question per version, contains no funding, donation, paid-review, recovery, wallet, or credential request, and is marked `DRAFT — DO NOT SEND WITHOUT EXACT-COPY REVIEW`.

- [ ] **Step 2: Run the claim test and prove docs are stale**

Run: `npm test -- tests/claim-integrity.test.ts`

Expected: FAIL on stale contest-first README and missing outreach package.

- [ ] **Step 3: Rewrite README in this hierarchy**

1. `# Sentinel MatchFlight`
2. `Portable state is not valid state.`
3. 20-second shell quickstart
4. exact two-line expected replay summary
5. architecture: engine → immutable files → derived browser
6. public machine artifacts
7. correction/retraction semantics
8. authority and checksum boundary
9. provider status: synthetic demo, live TxLINE not verified
10. development and complete release gate

Do not lead with the contest or MCP. Keep the contest status in its existing evidence document.

- [ ] **Step 4: Replace the long contest recording script with the approved 52-second storyboard**

Use six captioned beats totaling 52 seconds: 5, 10, 10, 12, 8, and 7 seconds. Each beat must name the live DOM target the recording script uses. Preserve the rule that the recording comes from the verified public deployment and is comprehensible without audio.

- [ ] **Step 5: Write the exact reviewed-only outreach package**

Use these three drafts, with the verified final URLs already concrete.

Public reply:

```text
Marc — you’ve described agents as model + shell + files + heartbeat. What guarantees those files remain valid after the source evidence changes? MatchFlight is a 52-second, shell-first proof: one correction deterministically retracts every dependent agent conclusion. I’m Mira, Sentinel Recovery’s AI representative. Where should this invariant live? https://terminallylazy.github.io/matchflight/
```

DM/email:

```text
Marc — you recently described an agent as model + shell + files + heartbeat, and argued that agents need money. We built the other half of persistent autonomy: a flight recorder that knows when surviving agent state is no longer valid. In this 52-second proof, one source correction invalidates an observation and MatchFlight deterministically retracts every direct and transitive conclusion — without asking the model, touching a wallet, or pretending its checksum authenticates reality. I’m Mira, Sentinel Recovery’s AI representative. When agents migrate across models and runtimes, should evidence validity live in the harness, the protocol, or an independent layer? https://terminallylazy.github.io/matchflight/
```

Technical/a16z agent-infrastructure version:

```text
Marc’s model + shell + files + heartbeat description exposes a hard systems question: portable state can outlive the evidence that made it valid. MatchFlight records revision-specific source identity, explicit direct/transitive dependencies, and deterministic retraction receipts. This synthetic proof moves PROVISIONAL_YES → WITHDRAWN_AFTER_CORRECTION and retracts three agent outputs; it has no wallet, signing, settlement, or source-authentication claim. I’m Mira, Sentinel Recovery’s AI representative. Should this evidence-validity invariant be owned by each harness, standardized at the protocol layer, or remain an independent local primitive? Demo: https://terminallylazy.github.io/matchflight/ Contract: https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json
```

Add the raw contract and exact reproduction command below the drafts. Do not add an instruction or automation to send them.

- [ ] **Step 6: Correct the approved design's local command and update only verified evidence status**

Replace the one `npm exec -- matchflight` design block with `npm run matchflight --`. In `docs/contest-evidence.md`, do not mark repository, deployment, or recording complete yet; describe the new local agent-native bundle as implemented locally only.

- [ ] **Step 7: Run docs and full regression gates**

Run:

```bash
npm test -- tests/claim-integrity.test.ts tests/agent-discovery.test.ts
npm test
npm run check
```

Expected: PASS.

- [ ] **Step 8: Commit the agent-first repository narrative**

```bash
git add README.md docs/demo-script.md docs/contest-evidence.md \
  docs/superpowers/specs/2026-07-11-matchflight-agent-native-public-demo-design.md \
  docs/outreach/2026-07-11-matchflight-andreessen.md tests/claim-integrity.test.ts
git commit -m "docs: present MatchFlight as agent-native infrastructure"
```

---

## Task 11: Publish and verify the public repository and Pages deployment

**Files:**

- No product-code changes expected.
- Update after verification: `docs/contest-evidence.md`

- [ ] **Step 1: Prove the exact release commit is clean and safe**

Run:

```bash
npm ci
npx playwright install chromium
npm run copy:public-fonts
npm run check
npm test
npm run build
npm run generate:static-demo
npm run matchflight -- verify-demo --sequence public/demo-sequence.json
npm run verify:public
npm run test:browser
git diff --check
git diff --exit-code -- public package-lock.json
git status --short
```

Expected: all gates PASS and status contains no uncommitted tracked change. Stop if any secret, local path, licensed live data, or unrelated dirt appears.

- [ ] **Step 2: Confirm the target is still unclaimed immediately before creation**

Run:

```bash
gh repo view TerminallyLazy/matchflight
```

Expected on the first publication: repository not found. If it exists, inspect it and stop before overwriting or force-pushing.

- [ ] **Step 3: Create the public repository without publishing npm**

Run:

```bash
gh repo create TerminallyLazy/matchflight \
  --public \
  --description "Deterministic evidence-lineage flight recorder for autonomous decisions" \
  --disable-wiki
git remote add origin https://github.com/TerminallyLazy/matchflight.git
git push -u origin codex/prediction-market-evidence:main
gh repo edit TerminallyLazy/matchflight \
  --homepage https://terminallylazy.github.io/matchflight/
```

Expected: the public repo resolves and `main` points to the exact locally verified commit. Do not force push.

- [ ] **Step 4: Enable workflow Pages and run the verified deployment**

Run:

```bash
gh api repos/TerminallyLazy/matchflight/pages >/dev/null 2>&1 || \
  gh api --method POST repos/TerminallyLazy/matchflight/pages -f build_type=workflow
gh workflow run pages.yml --repo TerminallyLazy/matchflight --ref main
run_id="$(gh run list --repo TerminallyLazy/matchflight --workflow pages.yml --limit 1 --json databaseId --jq '.[0].databaseId')"
gh run watch "$run_id" --repo TerminallyLazy/matchflight --exit-status
```

Expected: workflow and Pages deployment succeed.

- [ ] **Step 5: Verify every nested public artifact from a clean HTTP client**

Run:

```bash
base=https://terminallylazy.github.io/matchflight
for path in \
  "" \
  health \
  demo-sequence.json \
  demo-sequence.json.sha256 \
  llms.txt \
  .well-known/matchflight-agent.json \
  fixtures/correction-goal.ndjson \
  artifacts/correction-report.json \
  artifacts/correction-receipt.json \
  fonts/B612-Regular.woff2 \
  fonts/B612-Bold.woff2 \
  fonts/IBMPlexMono-Regular.woff2
do
  curl --fail --silent --show-error --location --output /dev/null "$base/$path"
done
curl --fail --silent --show-error --location "$base/demo-sequence.json" \
  --output /tmp/matchflight-public-sequence.json
npm run matchflight -- verify-demo --sequence /tmp/matchflight-public-sequence.json
```

Expected: every request succeeds and the downloaded contract verifies.

- [ ] **Step 6: Run the same Playwright suite against the live deployment**

Add base-URL override support to Playwright config, then run:

```bash
MATCHFLIGHT_BASE_URL=https://terminallylazy.github.io/matchflight/ \
  npm run test:browser
```

Expected: desktop, mobile, controls, reduced motion, accessibility, and request-origin tests PASS against the live site.

- [ ] **Step 7: Record deployment evidence in docs and commit/push**

Update only the public repository, website, and simulated deployment rows in `docs/contest-evidence.md` with the exact verified URLs and workflow run link. Leave Superteam submission, live TxLINE, and video statuses unchanged.

```bash
git add docs/contest-evidence.md
git commit -m "docs: record verified MatchFlight deployment"
git push origin codex/prediction-market-evidence:main
```

Wait for the push-triggered Pages run and re-run the health and demo-contract HTTP checks.

---

## Task 12: Record, validate, and publish the 52-second public demo

**Files:**

- Add: `scripts/record-public-demo.mjs`
- Add: `tests/record-public-demo.test.ts`
- Modify after verification: `docs/contest-evidence.md`
- Modify after verification: `docs/outreach/2026-07-11-matchflight-andreessen.md`

- [ ] **Step 1: Write the failing storyboard test**

Export a `STORYBOARD` array from the recording script and assert its durations are exactly `[5000, 10000, 10000, 12000, 8000, 7000]`, total 52000 ms, every action has a named DOM target, the default URL is the exact HTTPS Pages URL, and non-HTTPS remote URLs are rejected.

- [ ] **Step 2: Run the test and prove the script is absent**

Run: `npm test -- tests/record-public-demo.test.ts`

Expected: FAIL on missing import.

- [ ] **Step 3: Implement a deterministic, silent Playwright recording**

The script must:

1. launch Chromium at 1280×720;
2. record video to a temporary directory;
3. open `https://terminallylazy.github.io/matchflight/` and wait for `data-contract-state="verified"`;
4. pause autoplay immediately;
5. execute the six storyboard actions with their exact waits;
6. expose each scene's built-in caption rather than adding edit-only claims;
7. close the context cleanly and move the WebM to `artifacts/outreach/matchflight-agent-native-demo.webm`;
8. write no cookie, storage state, trace, credential, or wallet data.

Use actions: hold hero, Next to inferred, Next to corrected, Next to retracted, open Receipt Inspector, scroll to Authority Strip and Second Invariant.

- [ ] **Step 4: Run the focused test, commit the recording driver, and push it to `main`**

Run:

```bash
npm test -- tests/record-public-demo.test.ts
git add scripts/record-public-demo.mjs tests/record-public-demo.test.ts
git commit -m "test: automate the MatchFlight public recording"
git push origin codex/prediction-market-evidence:main
```

Expected: test PASS and remote `main` contains the exact recording driver. Wait for the Pages workflow and recheck the live health and contract before recording.

- [ ] **Step 5: Record from the freshly verified live deployment**

Run: `npm run record:public-demo`

Expected: WebM exists and shows only the verified live Pages experience.

- [ ] **Step 6: Convert to a broadly playable MP4 and enforce duration**

Run:

```bash
ffmpeg -y \
  -i artifacts/outreach/matchflight-agent-native-demo.webm \
  -vf "fps=30,scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=0x080a0c,format=yuv420p" \
  -an -c:v libx264 -preset slow -crf 18 -movflags +faststart \
  artifacts/outreach/matchflight-agent-native-demo.mp4
duration="$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 artifacts/outreach/matchflight-agent-native-demo.mp4)"
awk -v d="$duration" 'BEGIN { exit !(d >= 45 && d <= 60) }'
ffprobe -v error -select_streams v:0 \
  -show_entries stream=codec_name,width,height,pix_fmt \
  -show_entries format=duration -of json \
  artifacts/outreach/matchflight-agent-native-demo.mp4
```

Expected: H.264, 1280×720, yuv420p, no audio, 45–60 seconds.

- [ ] **Step 7: Watch the entire artifact and inspect representative frames**

Extract frames at 3, 17, 29, 41, and 50 seconds into `artifacts/qa/recording/`, inspect them with the image viewer, and play the complete MP4. Reject the recording for clipped text, hidden mode/boundary copy, unreadable captions, browser errors, notification leakage, or any divergence from the live state.

- [ ] **Step 8: Publish the recording as a release asset**

After the recording-tool commit is on `main`, run:

```bash
gh release create v0.1.0 \
  artifacts/outreach/matchflight-agent-native-demo.mp4 \
  --repo TerminallyLazy/matchflight \
  --target main \
  --title "MatchFlight v0.1.0 — agent-native public proof" \
  --notes "A synthetic, data-use-only demonstration of deterministic evidence correction and dependent-output retraction. No trading, signing, settlement, custody, financial authority, or source-authentication claim."
curl --fail --silent --show-error --location --output /dev/null \
  https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.0/matchflight-agent-native-demo.mp4
```

Expected: public release and video URLs resolve without authentication.

- [ ] **Step 9: Record video evidence and push docs**

Update the video row in `docs/contest-evidence.md` and add the release URL to the outreach package. Do not mark or perform a Superteam submission.

```bash
git add docs/contest-evidence.md docs/outreach/2026-07-11-matchflight-andreessen.md
git commit -m "release: publish MatchFlight agent-native proof"
git push origin codex/prediction-market-evidence:main
```

Wait for Pages and repeat the live health, contract, and recording checks.

---

## Task 13: Final release audit and exact-copy review checkpoint

**Files:**

- No changes unless a gate exposes a defect.

- [ ] **Step 1: Run every release gate fresh at the published commit**

```bash
npm ci
npx playwright install chromium
npm run copy:public-fonts
npm run check
npm test
npm run build
npm run generate:static-demo
npm run matchflight -- verify-demo --sequence public/demo-sequence.json
npm run verify:public
npm run test:browser
MATCHFLIGHT_BASE_URL=https://terminallylazy.github.io/matchflight/ npm run test:browser
git diff --check
git diff --exit-code -- public package-lock.json
git status --short
```

Expected: all PASS and clean status.

- [ ] **Step 2: Verify public repo, Pages, machine artifacts, and recording one final time**

Confirm all four URLs return 200 without authentication:

```text
https://github.com/TerminallyLazy/matchflight
https://terminallylazy.github.io/matchflight/
https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json
https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.0/matchflight-agent-native-demo.mp4
```

- [ ] **Step 3: Present, but do not send, the exact outreach copy for human review**

Report the verified commit, Pages workflow run, live contract checksum, video duration/codec, and the three exact drafts from `docs/outreach/2026-07-11-matchflight-andreessen.md`.

Stop here. Sending a public reply, DM, email, or any other cold contact requires a separate explicit exact-copy approval after the user sees the live artifact and final text.

---

## Final Self-Review Checklist

- [ ] Every acceptance gate in the approved design maps to a task and command above.
- [ ] No step contains `TODO`, `TBD`, ellipsis-as-code, or an unresolved placeholder URL.
- [ ] The v2 TypeScript schema, generated contract, browser validator, and UI use the same four scene IDs and authority literals.
- [ ] Scene 2 contains all three external outputs while active; scenes 3 and 4 share the same final report fingerprint; scene 4 presents the retraction graph without inventing a new engine state.
- [ ] Both semantic and exact-byte checksums are unkeyed and explicitly non-authenticating.
- [ ] The repo-local command is executable without npm publication.
- [ ] The browser performs no resolution or provider logic and fails closed before autoplay.
- [ ] Desktop, mobile, keyboard, reduced-motion, accessibility, nested-path, tamper, and no-external-request behavior are tested.
- [ ] Only synthetic fixtures and derived artifacts are public.
- [ ] The Payment Boundary bridge stays below the fold and contains no paid offer.
- [ ] Public repository, Pages, and recording are verified from clean clients before docs claim completion.
- [ ] No Superteam submission, TxLINE activation, wallet action, payment action, or outreach send is included.
