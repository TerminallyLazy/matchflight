# MatchFlight 52-second public demo storyboard

This is a recording plan, not evidence that a video has been recorded or published. The target URL is <https://terminallylazy.github.io/matchflight/>, but it is not considered live until the freshly published build and every nested artifact pass clean-client verification.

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

## Recording acceptance gate

- [ ] the six uninterrupted holds are exactly 5, 10, 10, 12, 8, and 7 seconds;
- [ ] the total encoded duration is exactly 52 seconds with no hidden post-roll;
- [ ] the source is the freshly verified HTTPS deployment, not localhost;
- [ ] `data-contract-state="verified"` appears before the first beat;
- [ ] all six built-in captions are readable without audio;
- [ ] synthetic input and non-financial authority remain visible;
- [ ] no token, credential, wallet extension, personal notification, or licensed raw event appears;
- [ ] no official result, source-authentication, settlement, payout, adoption, or publication claim is introduced;
- [ ] the final video URL remains absent from outreach until the recording itself is verified.
