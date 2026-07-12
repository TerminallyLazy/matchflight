# TxODDS Prediction Markets and Settlement evidence ledger

Track facts below were checked against the first-party Superteam listing on 2026-07-10. Re-check status and wording immediately before submission.

## Official opportunity

- Track: **Prediction Markets and Settlement**
- Status: open and global at the verification time
- Deadline: **2026-07-19 23:59 UTC**
- Prize pool: **18,000 USDT** (12,000 / 4,000 / 2,000)
- Listing: <https://superteam.fun/earn/listing/prediction-markets-and-settlement>
- Official TxLINE schema: <https://txline.txodds.com/docs/docs.yaml>
- Official examples: <https://github.com/txodds/tx-on-chain/tree/main/examples/devnet>
- Access note: the listing advertises free TxLINE premium World Cup access through the deadline; MatchFlight does not activate access on the owner's behalf.

The listing accepts individuals, teams of up to three, and AI agents, while requiring a real person, team, or entity to own the submission. AI assistance does not transfer ownership or grant an agent financial authority.

## What judges require

The submission must be a working product, not a wireframe or concept. The published deliverables and screening gates include:

- primary use of TxLINE data;
- a deployed mainnet/devnet build;
- a public repository;
- a public demo video no longer than five minutes;
- a working website, API, or devnet endpoint;
- technical documentation naming the exact TxLINE endpoints used;
- feedback on the TxLINE API experience;
- a human-owned Superteam submission.

The track emphasizes live or simulated TxLINE ingestion, a compelling prediction-market UX, and deterministic resolution or validation. The listing permits simulated TxLINE data for judging, but its ideal submission is a deployed build using TxLINE feeds. Proof verification is valuable, but MatchFlight must not imply cryptographic verification before it exists.

## Requirement-by-requirement status

| Gate | Status | Current evidence | What remains |
| --- | --- | --- | --- |
| Working product | **Achieved publicly** | The tested engine, repository-local CLI, immutable files, and derived browser are published in the [public repository](https://github.com/TerminallyLazy/matchflight); the [synthetic Pages proof](https://terminallylazy.github.io/matchflight/) and [current 52-second recording](https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4) are publicly verified. | Keep the linked repository, Pages proof, and release asset available and synchronized for human review. |
| Agent-native shell/file bundle | **Achieved publicly** | `npm run matchflight --` operates on repository files, while the public bundle exposes `llms.txt`, the [`.well-known/matchflight-agent.json`](https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json) manifest, synthetic fixture, generated report and receipt, and validated four-scene browser projection. | Keep the machine manifest, files, commands, and derived browser contract version-aligned. |
| TxLINE is primary data input | **Partial** | TxLINE event schema, synthetic TxLINE-shaped fixtures, and a typed client for the official score endpoints. | Exercise an activated mainnet/devnet stream or clearly label the final judging build as simulated TxLINE input. Do not claim a live run until recorded. |
| Live or simulated ingestion | **Achieved publicly for simulation** | `npm run serve` replays deterministic synthetic events; the reviewed four-scene synthetic replay is deployed at <https://terminallylazy.github.io/matchflight/> and was verified by [Pages run 29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526). | Document that the final video uses simulation unless an owner-authorized live/devnet feed is separately activated and recorded. |
| Deterministic resolution/validation | **Achieved publicly for synthetic proof** | The public contract records `PROVISIONAL_YES` moving to `WITHDRAWN_AFTER_CORRECTION` with direct and transitive retractions. The current v0.1.1 recording communicates the same provisional-to-withdrawn causal story in visible natural-language captions: [52.000-second release asset](https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4). `finalOutcome` remains `null`, and unsafe ambiguity still quarantines or escalates. | Preserve the synthetic and provisional labels: MatchFlight withdraws a candidate and does not produce an official settlement result. |
| Compelling prediction-market UX | **Partial** | The [public flight recorder](https://terminallylazy.github.io/matchflight/) and [current 52-second video](https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4) show four immutable scenes, revision-specific evidence, dependency edges, reason codes, a raw receipt, fail-closed state, and persistent authority limits. Live and local browser coverage passes 16/16 for keyboard controls, reduced motion, narrow reflow, announcements, contrast, and request boundaries. | Judge feedback and adoption evidence remain unmeasured; the polished proof is not represented as market validation. |
| Proof verification | **Missing** | Proof-shape input is recorded; explicit proof failure quarantines. | Add an official verifier bound to the exact event before any `ACCEPT_AS_VERIFIED` claim. The report fingerprint alone is not proof. |
| Deployed mainnet/devnet build | **Missing** | No owner-authorized mainnet/devnet URL or run is recorded. The public Pages surface is a static simulated proof and does not satisfy this gate. | Complete an owner-authorized mainnet/devnet run or an explicit simulated-only submission, if the track accepts that final mode. |
| Public repository | **Achieved publicly** | The scrubbed repository is public at <https://github.com/TerminallyLazy/matchflight>; [Pages run 29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526) completed successfully from its public `main` branch at `aadc46566878ba6cd7f69948f7f7731266d355ba`. | Keep fixtures, code, tests, license/readme, and published artifacts free of secrets and licensed raw archives. |
| Website/API endpoint | **Achieved publicly as a static Pages demo** | <https://terminallylazy.github.io/matchflight/> exposes only the reviewed static assets, `health`, machine manifest, and validated synthetic sequence; [Pages run 29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526) is the recorded deployment evidence. | Keep the surface explicitly static and synthetic; no live TxLINE feed or public dynamic API has been verified. |
| Demo video <= 5 minutes | **Achieved publicly** | Release [v0.1.1](https://github.com/TerminallyLazy/matchflight/releases/tag/v0.1.1) targets `aadc46566878ba6cd7f69948f7f7731266d355ba`. Its [52.000-second silent H.264 recording](https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4) is 3,040,623 bytes, 1280×720 `yuv420p` at 30 fps, and 1,560 frames. Full-stream decode, representative-frame inspection, every-2-second QA, and anonymous retrieval passed; SHA-256 is `43d5becc53664c8143a9ed72a625a5d65aeec5d9e07abe861080b2a8583012d9`. | Keep the release asset public, preserve its explicit synthetic/data-use-only boundary, and reference it in the human-owned submission. |
| Exact endpoint documentation | **Achieved in repo** | Endpoint inventory below and in `README.md`. | Keep it synchronized with the final deployed code and name which methods are actually exercised in the video. |
| TxLINE API feedback | **Drafted, not delivered** | Implementation-derived feedback below. | Submit it through the contest's accepted channel and retain a public or sponsor-visible reference. |
| Human-owned submission | **Missing** | No submission URL or receipt is recorded. | Human owner reviews all claims, accepts terms, and submits the public artifacts. |

The GitHub repository, static Pages surface, simulated replay, and 52-second recording are verified public evidence. They do not change the missing mainnet/devnet, live-TxLINE, proof-verification, API-feedback delivery, or human-owned Superteam submission statuses above.

## Exact TxLINE endpoints

Allowed origins:

- `https://txline.txodds.com`
- `https://txline-dev.txodds.com`

Implemented read methods:

1. `GET /api/scores/stream`
   - SSE input used by `serve-live`;
   - optional `fixtureId` query parameter;
   - optional `Last-Event-ID` request header;
   - `Authorization: Bearer <guest JWT>` and `X-Api-Token: <activated API token>`.
2. `GET /api/scores/historical/{fixtureId}`
   - bounded historical replay client method;
   - implemented and tested, but not currently invoked by `serve-live`.
3. `GET /api/scores/stat-validation?fixtureId={fixtureId}&seq={seq}&statKeys={commaSeparatedKeys}`
   - bounded stat-validation client method;
   - implemented, but not directly exercised by the current client test suite or bound to a cryptographic verifier or the demo flow.

The client allowlists only the two exact HTTPS origins and rejects base paths, redirects, malformed event shapes, and oversized responses. None of these requests activate a subscription, create a wallet, sign, broadcast, wager, trade, settle, or move money.

The local, derived demo endpoint is `GET /api/resolution-demo`. It is not a TxLINE endpoint and returns no official result or settlement proof; it projects the current MatchFlight report into the bounded `prediction-resolution/v1` view.

The isolated public `POST /api/replay` helper accepts synthetic envelopes only. It rejects caller-labeled `txline-live` or `txline-historical` input because its reproducibility checksum is intentionally unkeyed and cannot authenticate a live source.

The static Pages surface has no POST routes. It exposes only the generated four-frame synthetic replay and public UI assets; the Node replay and output-registration endpoints are not part of that artifact.

## API feedback draft

This is implementation-derived feedback, not proof that feedback has been submitted:

1. Document a stable correction/supersession identifier in score events so consumers do not need to infer the target of `Action Amend` from nested `Previous` and `New` values.
2. Specify the SSE resume contract for `Last-Event-ID`, sequence gaps, replay windows, and whether fixture-filtered streams preserve global or per-fixture ordering.
3. Publish a complete response schema and verification procedure for `/api/scores/stat-validation`, including the exact event fields and network state bound by a proof.
4. State response-size expectations and rate limits for historical replay so clients can choose safe bounds and backoff behavior.
5. Provide explicit hackathon guidance for screenshots, videos, derived receipts, and public demos so teams can demonstrate value without redistributing licensed raw events.

## Market-context adapters are not the core feed

- Polymarket: a bounded, read-only Gamma `GET /markets` metadata adapter for one condition ID. It does not use the CLOB and is not wired into the public demo.
- Kalshi: network access is hard-disabled with `LICENSE_NOT_AUTHORIZED`; only synthetic fixtures are accepted.
- Provider-neutral snapshots can retract dependent analysis when semantic metadata changes, but they cannot prove an official market outcome or settlement.

TxLINE remains the contest's primary event-data path. These adapters must not be presented as trading integrations or substitutes for TxLINE.

## Activation, authority, and data boundary

The owner must separately activate any required TxLINE access and provide the resulting guest JWT and API token as runtime secrets. MatchFlight never requests a private key, signs an activation, connects a wallet, or broadens the owner's delegated authority.

No raw TxLINE payload is committed. Public demo fixtures are synthetic and schema-shaped. Runtime credentials and live payload archives stay out of source control. Before deployment, the human owner must confirm what derived data the sponsor permits the public surface to display.

## Submission proof checklist

Do not mark this track ready until every item has an inspectable reference:

- [x] final tests and build pass at recorded commit `aadc46566878ba6cd7f69948f7f7731266d355ba` and Pages run [29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526);
- [x] final UI shows the synthetic mode and no-financial-authority boundary;
- [x] simulated mode is explicitly declared; no activated live/devnet run is claimed;
- [x] public repository URL resolves without authentication;
- [x] public static website URL resolves from a clean client;
- [x] demo video is public and timed at no more than five minutes;
- [ ] an activated live/mainnet/devnet run is recorded;
- [ ] proof verification is implemented and recorded;
- [ ] video and docs name the exact TxLINE endpoints actually exercised;
- [ ] TxLINE API feedback is delivered and referenced;
- [x] no keys, tokens, licensed raw archives, or wallet actions are present;
- [ ] human owner reviews and completes the Superteam submission.
