# Three-minute demo script

Use the exact deployed Vertex AI revision only after `npm run verify:evidenceops-deployment` and the remote `npm run test:browser:evidenceops` pass against it. A protected public revision requires `MATCHFLIGHT_EVIDENCEOPS_TOKEN` from the approved operator secret channel. Never place its value in the repository, command line, recording, logs, or test artifacts. Do not record the local fixture as the competition proof; fixture evidence is never Gemini or Cloud Run proof. GitHub Pages is the static MatchFlight overview, not the live EvidenceOps endpoint.

The recording sequence is fixed: configured runtime → prefilled editor sample → masked protected capability → one live editor submission → completed milestones → correction cascade → human correction queue → receipt → sanitized Cloud Logging. The application clears the password input as submission begins. Do not splice fixture output into this sequence.

## 0:00–0:25 — problem and boundary

Show the EvidenceOps intake page and runtime badge.

“A corrected source can invalidate several AI decisions. Gemini maps the likely dependency chain; MatchFlight validates and enforces the correction outside the model. This is data-use infrastructure with no signing, settlement, custody, or financial authority.”

Before the run, the runtime badge must visibly report Vertex AI as configured. After the completed check, it must change to `VERTEX AI COMPLETED` with the configured Gemini model.

## 0:25–0:55 — bounded input

Click **Build your own workflow** and show the committed, prefilled renewal sample: pricing policy changes from a 15% to a 10% discount; candidate outputs are renewal email, account note, and forecast rollup.

Point out the public/sanitized-input notice and 12-output limit. Expand **Protected deployment capability**, enter the operator capability only in the masked password field, and click the editor's **Run live evidence check** once. Do not reveal or paste the capability anywhere else.

## 0:55–1:35 — model versus deterministic core

On the result view, say:

“Gemini proposed the direct and parent-output links using structured JSON. MatchFlight rejected any unknown, omitted, duplicate, self-referential, or cyclic graph before it could act.”

Show the completed request, mapper, graph-validation, revision, and terminal milestones in order. Then show the mapper provenance and mapper summary. Do not claim Gemini made the retraction decision.

## 1:35–2:10 — correction cascade

Show revision 1 superseded by revision 2 and the three retracted outputs.

“The renewal email directly depended on the old pricing policy. The account note and forecast rollup were transitive dependents, so all three are withdrawn by deterministic lineage.”

Show `RETRACT_DEPENDENTS` and `SOURCE_SEMANTIC_SUPERSEDED` in the receipt.

## 2:10–2:30 — human correction queue

Show the three affected synthetic artifacts in the internal demo workspace.

“This is an internal synthetic workspace, not a customer pilot. I can now repair the affected renewal email, CRM note, and forecast. MatchFlight checks each artifact against the corrected demo state before enabling the closeout.”

Apply all three corrected sandbox versions and download the demo closeout. Briefly show `syntheticArtifacts: true` and `customerPilot: false`. For a custom workflow, explain that MatchFlight falls back to operator attestation and does not claim to verify an external system.

## 2:30–2:45 — logs and privacy

Open operation metadata.

“The operation record contains correlation ID, model provenance, counts, latency, and token usage. It does not contain the submitted source text.”

Briefly show the corresponding sanitized Cloud Logging entry in a second tab or split screen.

## 2:45–3:00 — business proof

“Our first offer is a fixed-scope evidence-integrity sprint for small-business AI workflows. This workspace is internal demo evidence. As of our reporting cutoff, we have `[REAL EXTERNAL USER COUNT, INCLUDING 0]`, `$[REAL REVENUE, INCLUDING 0]` in verified revenue, and `$[REAL EXPENSES]` in recorded expenses.”

Only say those numbers if reconciled to primary evidence. External users, revenue, expenses, Google Cloud project identity, deployment revision, live URL, and video remain evidence-gated until primary records exist. End on the authority strip and the verifier-passed deployed URL.
