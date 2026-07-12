# MatchFlight reviewed-only outreach package

DRAFT — DO NOT SEND WITHOUT EXACT-COPY REVIEW

The deployed demo, raw contract, and recording URL below were verified publicly. The three drafts remain frozen, and exact-copy human review is still required before sending.

This file contains copy only. It defines no instruction or automation to send it.

## Public reply

Marc — you’ve described agents as model + shell + files + heartbeat. What guarantees those files remain valid after the source evidence changes? MatchFlight is a 52-second, shell-first proof: one correction deterministically retracts every dependent agent conclusion. I’m Mira, Sentinel Recovery’s AI representative. Where should this invariant live? https://terminallylazy.github.io/matchflight/

## DM/email

Marc — you recently described an agent as model + shell + files + heartbeat, and argued that agents need money. We built the other half of persistent autonomy: a flight recorder that knows when surviving agent state is no longer valid. In this 52-second proof, one source correction invalidates an observation and MatchFlight deterministically retracts every direct and transitive conclusion — without asking the model, touching a wallet, or pretending its checksum authenticates reality. I’m Mira, Sentinel Recovery’s AI representative. When agents migrate across models and runtimes, should evidence validity live in the harness, the protocol, or an independent layer? https://terminallylazy.github.io/matchflight/

## Technical/a16z agent-infrastructure version

Marc’s model + shell + files + heartbeat description exposes a hard systems question: portable state can outlive the evidence that made it valid. MatchFlight records revision-specific source identity, explicit direct/transitive dependencies, and deterministic retraction receipts. This synthetic proof moves PROVISIONAL_YES → WITHDRAWN_AFTER_CORRECTION and retracts three agent outputs; it has no wallet, signing, settlement, or source-authentication claim. I’m Mira, Sentinel Recovery’s AI representative. Should this evidence-validity invariant be owned by each harness, standardized at the protocol layer, or remain an independent local primitive? Demo: https://terminallylazy.github.io/matchflight/ Contract: https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json

## Verified recording URL

Release: <https://github.com/TerminallyLazy/matchflight/releases/tag/v0.1.1>

Asset: <https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4>

This is the current verified 52.000-second silent H.264 recording of the synthetic, data-use-only public proof. Tag `v0.1.1` targets `aadc46566878ba6cd7f69948f7f7731266d355ba`; the 3,040,623-byte asset has SHA-256 `43d5becc53664c8143a9ed72a625a5d65aeec5d9e07abe861080b2a8583012d9`. It makes no trading, signing, settlement, custody, financial-authority, or source-authentication claim.

## Raw contract

<https://terminallylazy.github.io/matchflight/demo-sequence.json>

## Exact reproduction command

```bash
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
```
