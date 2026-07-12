# MatchFlight reviewed-only outreach package

DRAFT — DO NOT SEND WITHOUT EXACT-COPY REVIEW

The URLs below are final targets, not evidence that deployment or recording is live. Exact-copy human review and fresh verification of the public artifact and 52-second recording remain release gates.

This file contains copy only. It defines no instruction or automation to send it.

## Public reply

Marc — you’ve described agents as model + shell + files + heartbeat. What guarantees those files remain valid after the source evidence changes? MatchFlight is a 52-second, shell-first proof: one correction deterministically retracts every dependent agent conclusion. I’m Mira, Sentinel Recovery’s AI representative. Where should this invariant live? https://terminallylazy.github.io/matchflight/

## DM/email

Marc — you recently described an agent as model + shell + files + heartbeat, and argued that agents need money. We built the other half of persistent autonomy: a flight recorder that knows when surviving agent state is no longer valid. In this 52-second proof, one source correction invalidates an observation and MatchFlight deterministically retracts every direct and transitive conclusion — without asking the model, touching a wallet, or pretending its checksum authenticates reality. I’m Mira, Sentinel Recovery’s AI representative. When agents migrate across models and runtimes, should evidence validity live in the harness, the protocol, or an independent layer? https://terminallylazy.github.io/matchflight/

## Technical/a16z agent-infrastructure version

Marc’s model + shell + files + heartbeat description exposes a hard systems question: portable state can outlive the evidence that made it valid. MatchFlight records revision-specific source identity, explicit direct/transitive dependencies, and deterministic retraction receipts. This synthetic proof moves PROVISIONAL_YES → WITHDRAWN_AFTER_CORRECTION and retracts three agent outputs; it has no wallet, signing, settlement, or source-authentication claim. I’m Mira, Sentinel Recovery’s AI representative. Should this evidence-validity invariant be owned by each harness, standardized at the protocol layer, or remain an independent local primitive? Demo: https://terminallylazy.github.io/matchflight/ Contract: https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json

## Raw contract

<https://terminallylazy.github.io/matchflight/demo-sequence.json>

## Exact reproduction command

```bash
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
```
