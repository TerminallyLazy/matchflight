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

The `codex/xprize-evidenceops` lane generalizes MatchFlight beyond sports data for small-business AI workflows. Gemini on Vertex AI proposes a bounded dependency graph; MatchFlight rejects malformed or hallucinated topology and deterministically retracts every direct and transitive output affected by a source correction.

Run the explicitly labeled local fixture:

```bash
npm run dev:evidenceops
```

Open <http://127.0.0.1:4176/evidenceops/>. The local badge must read `LOCAL FIXTURE · DETERMINISTIC`; this path does not prove Gemini or Google Cloud execution. Production `serve-evidenceops` fails closed unless `GOOGLE_CLOUD_PROJECT` is supplied and uses the current `@google/genai` SDK through Vertex AI.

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
3. **Derived browser** — the static flight recorder validates the complete contract before playback, then renders only the selected immutable frame. It does not reproduce resolution rules, invent evidence, or fetch a live provider.

The same correction can therefore be reproduced from the shell, inspected as JSON, and observed in a browser without making the browser part of the decision path.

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

The engine also fails closed for sequence gaps, out-of-order events, conflicting duplicates, ambiguous amendments, overturned VAR goals, and explicit proof failure. Exact duplicates remain idempotent.

## Authority and checksum boundary

The public demo is synthetic and scoped to `data_use_only`. Every authority surface keeps `financialAuthority`, `canTrade`, `canSign`, `canSettle`, and `canVerifySettlement` false.

MatchFlight does not wager, trade, place orders, sign, settle, hold custody, verify settlement, authenticate a source, or move funds. `PROVISIONAL_YES` is evidence state, not an official outcome, and `WITHDRAWN_AFTER_CORRECTION` is not a market settlement.

Report fingerprints and the outer SHA-256 checksum are unkeyed reproducibility checks. They detect stale or modified bytes; they are not signatures, trusted timestamps, independent anchors, settlement proof, source-authentication proof, or proof of authorship.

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
