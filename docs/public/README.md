# Public flight recorder

## Overview

This is the contract for `public/`. It lives in `docs/public/` because the published directory accepts only the reviewed paths and bytes. Adding `public/README.md` would fail the release check. The recorder plays a synthetic replay; it does not call the EvidenceOps service or calculate a new outcome. `[scripts/verify-public-surface.mjs:verifyPublicSurface]` `[public/app.js:start]` `[public/app.js:renderScene]`

## Interface

- On load, `start()` fetches `./health` and `./demo-sequence.json` together. Both paths are relative to the page so playback works under `/matchflight/`. The recorder shell shows loading placeholders while the requests are pending. Evidence appears only after both responses pass validation. A startup failure hides the recorder. `[public/app.js:start]` `[scripts/serve-public.mjs:MOUNT]`
- `validateDemoSequence(input)` returns the checked sequence asynchronously. `DemoContractError` supplies a category for contract failures. The browser module also exports `canonicalJson` and `sha256Text` for reproducibility checks. `[public/contract.js:validateDemoSequence]` `[public/contract.js:DemoContractError]` `[public/contract.js:canonicalJson]` `[public/contract.js:sha256Text]`
- Previous, next and the arrow keys select a frame. Pause toggles autoplay; replay returns to the first frame and resumes. The graph, text dependencies, reason codes, raw frame and resolution status all come from the selected frame. `[public/app.js:showScene]` `[public/app.js:togglePause]` `[public/app.js:replay]` `[public/app.js:renderScene]`

## Invariants

- The standalone health file must report `ok`, `static-replay`, `data_use_only` and `financialAuthority: false`. The Node application's runtime `/health` is **not** the static health file. Use the static preview server for this UI. `[public/app.js:validateHealth]` `[src/server.ts:startServer]` `[scripts/serve-public.mjs:server]`
- `matchflight-static-demo/v2` requires four ordered scenes: `AGENT_OBSERVED` → `AGENT_INFERRED` → `SOURCE_CORRECTED` → `MATCHFLIGHT_RETRACTED`. The generator requires three external outputs before correction. The browser accepts exactly these top-level fields: `formatVersion`, `intervalMs`, `synthetic`, `frameOrder`, `fixture`, `report`, `authority`, `frames` and `integrity`. It requires `intervalMs: 4500` and `synthetic: true`. The links are fixed: `fixture.href` is `./fixtures/correction-goal.ndjson`, `report.href` is `./artifacts/correction-report.json` and `report.receiptHref` is `./artifacts/correction-receipt.json`. `[public/contract.js:validateRequiredStructure]` The final two scenes present the same corrected report, not two successive corrections. `[public/contract.js:validateVersionAndFrameOrder]` `[public/contract.js:FRAME_ORDER]` `[src/static-demo.ts:buildStaticDemoSequenceWithFixture]`
- Validation checks required structure, identifiers and data-only authority. Each frame's embedded health and resolution fingerprints must agree with the report fingerprint, which is recomputed from the canonical report body. `[public/contract.js:validateIdentifiers]` `[public/contract.js:validateAuthorityBoundaries]` `[public/contract.js:validateNestedReports]`
- The embedded checksum covers the canonical sequence **without** `integrity`. The `.sha256` sidecar instead covers the serialized JSON file, including formatting and its trailing newline. Neither authenticates the source. Playback checks the embedded checksum, not the sidecar. `[public/contract.js:validateOuterChecksum]` `[src/static-demo.ts:writeStaticDemoBundle]` `[public/app.js:start]`

## Side Effects

- Startup reads two JSON resources. Rendering updates the DOM, SVG, control state and accessibility announcements. A timer advances at the required 4,500 ms interval until paused or on the last frame. `[public/app.js:start]` `[public/app.js:renderScene]` `[public/app.js:scheduleNextScene]` `[src/static-demo.ts:buildStaticDemoSequenceWithFixture]`
- On startup failure, the UI stops the timer, clears the sequence, hides the recorder and supporting sections, and displays a failure category rather than partial evidence. `[public/app.js:failClosed]` `[public/app.js:validationCategory]`

## Verification

- From the repository root, run `npm test` and `npm run verify:public`. After `npm run build`, use `npm run matchflight -- verify-demo --sequence public/demo-sequence.json` to check the schema, nested report fingerprints and outer checksum. The browser also compares each embedded health and resolution fingerprint with its frame’s report fingerprint. Passing the CLI check does not establish that agreement. `[public/contract.js:validateNestedReports]` `[package.json:test]` `[package.json:verify:public]` `[src/cli.ts:main]` `[src/static-demo-contract.ts:verifyStaticDemoSequence]`
- Run `npm run test:browser` with `MATCHFLIGHT_BASE_URL` unset for the local Chromium preview. For manual playback, run `node scripts/serve-public.mjs` and open <http://127.0.0.1:4175/matchflight/>. `[package.json:test:browser]` `[playwright.config.ts:localBaseUrl]` `[scripts/serve-public.mjs:MOUNT]`
