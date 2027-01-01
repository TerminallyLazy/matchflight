# Sentinel MatchFlight

Portable state is not valid state.

MatchFlight is a deterministic, shell-first evidence-lineage flight recorder for autonomous decisions. It runs from files, records which revision-specific source evidence supports each agent conclusion, and retracts every direct and transitive dependent output when a correction invalidates that evidence. The browser is a derived view of immutable engine output, not the source of truth.

## 20-second shell quickstart

From this repository:

```bash
npm ci
npm run build
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
```

This package is private and is not published to npm. The `matchflight` command above is repository-local and requires the local build.

## EvidenceOps — Build with Gemini XPRIZE lane

The `codex/xprize-evidenceops` lane generalizes MatchFlight beyond sports data for small-business AI workflows. Gemini on Vertex AI proposes a bounded dependency graph. MatchFlight checks candidate IDs, parent references and cycles, then retracts every output reachable from the corrected source in the accepted graph. These checks cannot tell whether Gemini omitted a real dependency or proposed a plausible but incorrect one. `[src/evidence-ops.ts:impactedOutputIds]` `[src/evidence-ops.ts:runEvidenceOps]`

Run the explicitly labeled local fixture:

```bash
npm run dev:evidenceops
```

Open <http://127.0.0.1:4176/evidenceops/>. Expect `Fixture configured` on load. Run the sample and wait for `Local fixture · deterministic`; this path does not prove Gemini or Google Cloud execution. Production `serve-evidenceops` fails closed unless `GOOGLE_CLOUD_PROJECT` is supplied and uses the current `@google/genai` SDK through Vertex AI.

GitHub Pages remains the static MatchFlight overview; it is not the live EvidenceOps endpoint. The original `public/` proof remains byte-allowlisted and read-only. The EvidenceOps interface is mounted from a separate server-only directory so a writable hackathon workflow cannot weaken the published static contract. A Cloud Run URL may be added to Devpost only after `npm run verify:evidenceops-deployment` passes against that exact deployment. Architecture, Cloud Run gates, business plan, submission draft, and evidence ledgers are in [`docs/xprize/`](docs/xprize/README.md).

## Expected replay summary

The stable headline output is:

```text
PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION
3 dependent agent outputs retracted
```

The command then prints the report fingerprint and repository-relative output path so another agent can inspect and verify the generated file.

## Architecture: engine → immutable files → derived browser

1. **Deterministic engine** — the TypeScript engine ingests the approved synthetic NDJSON fixture, assigns revision-specific identities, applies correction rules, and emits explicit receipts and dependency edges.
2. **Immutable files** — the generated report, correction receipt, and four-frame `matchflight-static-demo/v2` sequence preserve the evidence and retraction state. They are the machine-readable handoff between runtimes and models.
3. **Derived browser** — the static flight recorder validates the complete contract before playback, then shows the selected immutable frame alongside a resolution path drawn from the inferred and retracted scenes. It does not reproduce resolution rules, invent evidence, or fetch a live provider.

The same correction can therefore be reproduced from the shell, inspected as JSON, and observed in a browser without making the browser part of the decision path.

## System Overview

Choose the runtime by the evidence you need. **File replay** reconstructs a score history from NDJSON. **Static playback** displays already generated evidence. **EvidenceOps** compares two versions of a text source in a new request; it does not edit a replay report. `[src/engine.ts:replay]` `[public/app.js:start]` `[src/evidence-ops.ts:runEvidenceOps]`

## Local Interface & Invariants

- The private ESM package requires Node.js 22 or newer. `npm run build` compiles `src/` to `dist/` with strict NodeNext settings, ES2022 output, declarations and source maps. The package import resolves to `dist/index.js`; the CLI runs `dist/cli.js`. `[package.json:engines]` `[package.json:exports]` `[package.json:bin]` `[tsconfig.json:compilerOptions]`
- The runtime image installs production dependencies, copies `dist/`, `public/` and `web/`, and runs `npm run start:evidenceops` as the `node` user on port 8080 by default. This is the service entry point, not the static preview. `[Dockerfile:CMD]` `[Dockerfile:PORT]` `[package.json:start:evidenceops]`
- Vitest runs in Node and excludes browser tests. The Chromium suite defaults to the static mount on port 4175; the EvidenceOps suite uses desktop Chrome and an emulated Pixel 5 on port 4176. With no remote base URL, each suite starts a local server or, outside CI, reuses one already running at the configured address. `[vitest.config.ts:defineConfig]` `[playwright.config.ts:localBaseUrl]` `[playwright.evidenceops.config.ts:localBaseUrl]`
- `MATCHFLIGHT_BASE_URL` selects the static test target. `MATCHFLIGHT_EVIDENCEOPS_BASE_URL` selects the service target; its Playwright configuration removes query and fragment, ensures a trailing `/evidenceops/` path and disables remote traces, screenshots and video. `[playwright.config.ts:remoteBaseUrl]` `[playwright.evidenceops.config.ts:normalizeEvidenceOpsBaseUrl]` `[playwright.evidenceops.config.ts:artifactPolicy]`

## Subdirectories & System Boundaries

Source references in these contracts use repository-relative paths.

- [src/ — engine and runtime](./src/README.md): public library, replay CLI, HTTP routes, evidence trackers and provider adapters. `[src/index.ts:buildStaticDemoSequence]` `[src/cli.ts:main]`
- [public/ — static flight recorder](./docs/public/README.md): read-only playback and browser validation. Its contract lives in `docs/public/` because the exact release allowlist rejects extra files under `public/`. `[public/contract.js:validateDemoSequence]` `[scripts/verify-public-surface.mjs:PUBLIC_SURFACE_ALLOWLIST]`
- [web/ — server-hosted applications](./web/README.md): the EvidenceOps editor, streaming client and correction review use the Node service, not GitHub Pages. `[src/server.ts:startServer]` `[web/evidenceops/evidenceops.js:initialize]`
- [scripts/ — release and deployment tools](./scripts/README.md): static preview, reviewed asset checks, recording, Cloud Run deployment and live service verification. `[scripts/verify-public-surface.mjs:verifyPublicSurface]` `[scripts/verify-evidenceops-deployment.mjs:verifyEvidenceOpsDeployment]`

## Global Invariants

- The source revision and its dependency links determine what a correction invalidates. A mapper can propose links, but MatchFlight validates the graph before applying a revision. Rendering and operator closeout do not grant financial authority or prove an external repair. `[src/retraction.ts:findTransitiveDependentOutputs]` `[src/evidence-ops.ts:validateAndOrderMap]` `[web/evidenceops/correction-review.js:createCorrectionCloseoutRecord]`
- Keep the generator and browser validators in sync. Report fingerprints and the sequence checksum cover canonical JSON; the public release manifest checks exact file bytes. A valid sequence can still fail the release check after a formatting change. `[src/static-demo-contract.ts:sealStaticDemoSequence]` `[public/contract.js:validateNestedReports]` `[public/contract.js:validateOuterChecksum]` `[scripts/verify-public-surface.mjs:verifyPublicSurface]`
- Do not substitute one health endpoint for the other. The recorder requires `static-replay`; the Node service reports runtime configuration. A configured mapper is not evidence that a live request completed. `[public/app.js:validateHealth]` `[src/server.ts:startServer]` `[scripts/verify-evidenceops-deployment.mjs:validateEvents]`

## Global Side Effects

- Replay writes the requested report. Static generation replaces published artifacts under `public/`. Browser tests write separate results under `artifacts/`. Use verification rather than regeneration when inspecting committed evidence. `[src/storage.ts:writeReport]` `[src/static-demo.ts:writeStaticDemoBundle]` `[playwright.config.ts:outputDir]` `[playwright.evidenceops.config.ts:outputDir]`
- Live score ingestion reads TxLINE and updates a local report. Vertex mode sends workflow data to Gemini; the local fixture constructs a graph in memory. Cloud Run deployment changes the remote service, while deployment verification submits a real sample request. `[src/cli.ts:serve-live]` `[src/gemini-evidence-mapper.ts:GeminiEvidenceMapper]` `[src/gemini-evidence-mapper.ts:FixtureEvidenceMapper]` `[scripts/deploy-evidenceops-cloud-run.sh:deploy_args]` `[scripts/verify-evidenceops-deployment.mjs:verifyEvidenceOpsDeployment]`

## System Verification

- From the repository root, run `npm run check` and `npm test` for TypeScript and Node tests. `[package.json:check]` `[package.json:test]`
- With both browser base URL overrides unset, run `npm run verify:public`, `npm run test:browser` and `npm run test:browser:evidenceops` to check the committed static bundle and both local UIs. The fixture suite does not replace the separate live deployment gate. `[package.json:verify:public]` `[package.json:test:browser]` `[package.json:test:browser:evidenceops]` `[package.json:verify:evidenceops-deployment]`

## Verified public release evidence

The reviewed synthetic proof is published and resolves without authentication:

- public demo: <https://terminallylazy.github.io/matchflight/> ([Pages run 29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526));
- public repository: <https://github.com/TerminallyLazy/matchflight>;
- current verified release: <https://github.com/TerminallyLazy/matchflight/releases/tag/v0.1.1>;
- current verified 52.000-second recording: <https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4>;
- machine manifest: <https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json>;
- raw replay contract: <https://terminallylazy.github.io/matchflight/demo-sequence.json>;
- agent-readable guide: [`public/llms.txt`](public/llms.txt);
- synthetic input: [`public/fixtures/correction-goal.ndjson`](public/fixtures/correction-goal.ndjson);
- derived report: [`public/artifacts/correction-report.json`](public/artifacts/correction-report.json);
- correction receipt: [`public/artifacts/correction-receipt.json`](public/artifacts/correction-receipt.json).

Release `v0.1.1` targets commit `aadc46566878ba6cd7f69948f7f7731266d355ba`. Its anonymous 3,040,623-byte recording is H.264 at 1280×720, `yuv420p`, 30 fps, silent, 52.000 seconds, and 1,560 frames; SHA-256 is `43d5becc53664c8143a9ed72a625a5d65aeec5d9e07abe861080b2a8583012d9`.

These links establish a public repository, static Pages proof, and existing release recording only. They do not establish live TxLINE ingestion, mainnet/devnet operation, official proof verification, adoption, or a contest submission.

## Correction and retraction semantics

The committed replay contains four ordered scenes: `AGENT_OBSERVED`, `AGENT_INFERRED`, `SOURCE_CORRECTED`, and `MATCHFLIGHT_RETRACTED`.

An apparent synthetic goal first supports a provisional `YES` candidate and three external-agent outputs. A later `Action Amend` changes the source record without rewriting history. MatchFlight preserves both source identities, emits `RETRACT_DEPENDENTS`, and retracts the direct outputs plus their transitive rollup. The bounded projection ends at `WITHDRAWN_AFTER_CORRECTION` with `finalOutcome: null`; it does not substitute a new official result.

The engine also fails closed for sequence gaps, out-of-order events, conflicting duplicates, ambiguous amendments, overturned VAR goals, and explicit proof failure. An exact duplicate leaves business outputs unchanged but adds a `DUPLICATE_IDEMPOTENT` quarantine receipt. The input count and digest, quarantine count and report fingerprint all change. `[src/engine.ts:MatchFlightEngine]`

## Authority and checksum boundary

The public demo is synthetic and scoped to `data_use_only`. Every authority surface keeps `financialAuthority`, `canTrade`, `canSign`, `canSettle`, and `canVerifySettlement` false.

MatchFlight does not wager, trade, place orders, sign, settle, hold custody, verify settlement, authenticate a source, or move funds. `PROVISIONAL_YES` is evidence state, not an official outcome, and `WITHDRAWN_AFTER_CORRECTION` is not a market settlement.

Report fingerprints and the outer SHA-256 checksum are unkeyed reproducibility checks. They detect mismatches with the recorded digests of canonical JSON. Whitespace and object key order do not affect those digests. The public release manifest checks exact file bytes; identifying an older, internally consistent bundle requires a trusted reference for the current release. The embedded digests are not signatures, trusted timestamps, independent anchors, settlement proof, source-authentication proof, or proof of authorship.

## Provider status

The complete public journey uses committed synthetic TxLINE-shaped data. Live or devnet TxLINE connectivity has not been verified with owner-provided credentials, and no live payload is published.

The read-only TxLINE client is limited to the documented HTTPS origins and implements:

- `GET /api/scores/stream`;
- `GET /api/scores/historical/{fixtureId}`;
- `GET /api/scores/stat-validation?fixtureId={fixtureId}&seq={seq}&statKeys={commaSeparatedKeys}`.

`serve-live` consumes the stream only after a human owner separately activates access and supplies authorized runtime credentials. Historical and stat-validation client methods are implemented, but stat-validation is not bound to an official verifier or the public demo.

Optional market context remains isolated from execution. The Polymarket Gamma adapter reads bounded public metadata for one condition ID and never touches the CLOB. Kalshi network access remains disabled with `LICENSE_NOT_AUTHORIZED`; its fixtures are synthetic only.

## Development and release gates

Local development and verification:

```bash
npm run check
npm test
npm run build
npm run generate:static-demo
npm run matchflight -- verify-demo --sequence public/demo-sequence.json
npm run verify:public
npm run test:browser
```

For a local static preview, serve `public/` from a loopback-only HTTP server. The Pages workflow stages only the exact reviewed public allowlist; it excludes source, environment files, credentials, licensed raw data, and Node write routes.

The public repository, static Pages bundle, and current v0.1.1 recording have passed their publication gates. The remaining contest and authority gates are deliberately separate:

- live or owner-authorized mainnet/devnet TxLINE input remains unverified;
- official proof verification remains unimplemented;
- TxLINE API feedback remains drafted but undelivered;
- a human-owned Superteam submission remains missing;
- outreach remains frozen pending separate exact-copy review.

The current evidence and unmet gates are recorded in [`docs/contest-evidence.md`](docs/contest-evidence.md). The storyboard and evidence for the current release recording are in [`docs/demo-script.md`](docs/demo-script.md). Neither document authorizes a submission, outreach send, wallet action, or provider activation.
