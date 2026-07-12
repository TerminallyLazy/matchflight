# MatchFlight 52-second public demo storyboard

This storyboard produced the current verified v0.1.1 replacement recording:

- release: <https://github.com/TerminallyLazy/matchflight/releases/tag/v0.1.1>;
- asset: <https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4>.

The complete recording and publication gate was rerun for this replacement. Tag `v0.1.1` targets commit `aadc46566878ba6cd7f69948f7f7731266d355ba`, and [Pages run 29187962526](https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526) verified the deployed source. The anonymous asset is 3,040,623 bytes: H.264, 1280×720, `yuv420p`, 30 fps, silent, 52.000 seconds, and 1,560 frames. Its SHA-256 is `43d5becc53664c8143a9ed72a625a5d65aeec5d9e07abe861080b2a8583012d9`.

The asset passed full-stream decode, representative-frame inspection, and every-2-second visual QA. The live and local browser suites both passed 16/16 against the release surface.

Record only from the freshly verified public deployment. Wait for `#flight-recorder[data-contract-state="verified"]`, pause autoplay immediately, and preserve the page's built-in captions and immutable scene order. Do not add edit-only claims, live provider data, credentials, wallet UI, narration-dependent meaning, or a substitute local build. The captions must make the recording comprehensible without audio.

The six beats total exactly 52 seconds: 5 + 10 + 10 + 12 + 8 + 7.

## Beat 1 — 5 seconds

**DOM target:** `#hero-title`

**Action:** Hold on the opening thesis and repository-local shell command.

**Visible caption:** Portable state is not valid state. MatchFlight is a shell- and file-native flight recorder for autonomous decisions.

## Beat 2 — 10 seconds

**DOM target:** `#next-control`

**Action:** Advance once to `[data-scene-id="AGENT_INFERRED"]`; keep `#story-title`, `#evidence-rail`, and `#dependency-graph` visible.

**Visible caption:** A synthetic TxLINE-shaped observation supports `PROVISIONAL_YES` and three evidence-dependent agent outputs.

## Beat 3 — 10 seconds

**DOM target:** `#next-control`

**Action:** Advance once to `[data-scene-id="SOURCE_CORRECTED"]`; hold on the source revision and supersession evidence.

**Visible caption:** The source amendment changes the evidence without rewriting history or inventing a replacement result.

## Beat 4 — 12 seconds

**DOM target:** `#next-control`

**Action:** Advance once to `[data-scene-id="MATCHFLIGHT_RETRACTED"]`; hold while `#dependency-graph`, `#dependency-list`, and `#reason-codes` show direct and transitive retractions.

**Visible caption:** One correction deterministically retracts every dependent conclusion: `PROVISIONAL_YES → WITHDRAWN_AFTER_CORRECTION`.

## Beat 5 — 8 seconds

**DOM target:** `#receipt-details`

**Action:** Open the Receipt Inspector and keep `#raw-frame` plus `#sequence-checksum` readable.

**Visible caption:** The raw receipt preserves revision identity, reason codes, and an unkeyed reproducibility checksum—not a signature or source-authentication proof.

## Beat 6 — 7 seconds

**DOM target:** `.authority-strip`

**Action:** Scroll through the Authority Strip to `.second-invariant`, ending with the closing thesis visible.

**Visible caption:** Evidence and data use only. No wagering, trading, signing, settlement, custody, or financial authority.

## Recorded acceptance evidence

- [x] the six uninterrupted holds are exactly 5, 10, 10, 12, 8, and 7 seconds;
- [x] the total encoded duration is exactly 52 seconds with no hidden post-roll;
- [x] the source is the freshly verified HTTPS deployment, not localhost;
- [x] `data-contract-state="verified"` appears before the first beat;
- [x] all six built-in captions are readable without audio;
- [x] synthetic input and non-financial authority remain visible;
- [x] no token, credential, wallet extension, personal notification, or licensed raw event appears;
- [x] no official result, source-authentication, settlement, payout, adoption, or publication claim is introduced;
- [x] the final video URL was added to the frozen outreach package only after the recording was verified.
- [x] full-stream decode, representative-frame inspection, and every-2-second visual QA pass;
- [x] the live and local browser suites pass 16/16.

This evidence applies to the current `v0.1.1` recording only. Any later replacement requires the complete recording and publication gate again.
