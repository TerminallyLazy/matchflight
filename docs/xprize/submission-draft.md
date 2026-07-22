# Submission draft — evidence-gated

Every bracketed marker is unresolved. Do not paste this into Devpost until it matches primary evidence.

## Project name

MatchFlight EvidenceOps

## One-line description

Gemini maps which AI-generated business outputs depend on a changing source; MatchFlight deterministically validates the graph and retracts every affected downstream decision.

## The problem

Small businesses increasingly use AI to draft renewal emails, update CRM notes, and roll values into forecasts. One policy or pricing fact can spread through several agents and tools. When that source is corrected, the organization may fix the first output but miss the transitive dependents. This creates an operational integrity gap: teams need to know which conclusions relied on which version of reality.

## What we built

MatchFlight EvidenceOps is a bounded evidence-correction workflow for AI-run small businesses. An operator supplies a workflow name, a source key, the original and corrected source, and up to twelve downstream output candidates.

Gemini `[LIVE MODEL ID UNPROVED]` on Vertex AI proposes a structured dependency map. MatchFlight then takes over outside the model. It rejects invented IDs, omitted candidates, duplicate outputs, self-links, unknown parents, and graph cycles. A deterministic revision tracker records the source change, identifies direct and transitive dependents, marks them retracted, and returns a SHA-256 reproducibility receipt.

The model cannot sign, settle, custody, move funds, or grant financial authority. The application operation log contains request digests, mapper provenance, counts, latency, and token usage; it excludes the submitted source text.

## Why Gemini

Dependency mapping is semantic. A rigid keyword system cannot reliably determine whether “included renewal value” depends on a pricing policy, or whether an account note feeds a forecast. Gemini handles that interpretation and returns bounded structured JSON. MatchFlight handles the parts that should not be probabilistic: allowed identities, complete candidate coverage, topology, revision order, retraction, and authority constraints.

This is not a generic chat wrapper. The useful output is a validated evidence graph and machine-readable correction receipt.

## Google Cloud architecture

`[UNPROVED DEPLOYMENT]` The intended deployed path is a Node.js container on Cloud Run using Application Default Credentials to call Gemini through Vertex AI with the current `@google/genai` SDK. Cloud Logging receives one-line structured operation records, which Cloud Run parses as structured payloads. A dedicated service account has Vertex AI user access. Input and output sizes, model output tokens, container concurrency, and maximum instances are bounded.

Before submission, replace this paragraph with the actual project, region, Cloud Run revision, service-account boundary, model version, and sanitized log evidence. Do not claim a fixture run as Google Cloud use.

GitHub Pages is the static MatchFlight overview, not the live EvidenceOps endpoint. Add the exact Cloud Run URL to Devpost only after `npm run verify:evidenceops-deployment` passes against that deployment. A local or deployed fixture is never Gemini execution or Cloud Run proof.

## Business and traction

Category: Small Business Services.

The first offer is a $1,500 fixed-scope evidence-integrity sprint: map one workflow, reproduce a correction cascade, and deliver a runnable regression fixture plus remediation memo. A request authorizes no payment; work starts only after a human-approved SOW and invoice. Hosted-team and agency/API pricing remain hypotheses.

As of this draft: `[EXTERNAL USERS UNPROVED]`, `[REVENUE UNPROVED]`, and `[EXPENSE TOTAL UNPROVED]`. Final counts must be reconciled to the dated ledgers and primary receipts. Internal developers, automated tests, and local fixture runs must not be counted as external users or Gemini usage.

## What the demo proves

`[UNPROVED LIVE DEMO]` The planned demo changes a renewal discount from 15% to 10%. Gemini proposes that a renewal email directly depends on the pricing policy and that an account note and forecast rollup depend transitively on that email. MatchFlight validates the graph and retracts all three outputs. The UI then shows the source revisions, mapper provenance, deterministic decision, reason code, receipt digest, and zero financial authority.

The local fixture can demonstrate the deterministic experience, but the final video must use the deployed Vertex AI path and visibly identify the model mode.

The final three-minute recording must show, in order: configured runtime → one live sample → completed milestones → correction cascade → receipt → sanitized Cloud Logging. Project identity, deployment revision, live URL, and video stay evidence-gated until primary records and the deployment-verifier proof exist.

## Provenance and safety

MatchFlight's original correction-aware engine and static synthetic demonstration existed before this EvidenceOps branch and are disclosed as starting technology. The generic evidence workflow, Gemini mapper, server endpoint, UI, logging boundary, deployment packaging, and competition evidence pack are hackathon-specific work.

Inputs during the competition are restricted to public or sanitized material. The implementation stores only evidence digests in its in-memory tracker and excludes source text from its application operation logs. These statements do not replace a review of the deployed Google Cloud data-processing and logging configuration.

## Links

- Deployed demo: `[UNPROVED URL]`
- Source branch/commit: `[UNPROVED URL AND COMMIT]`
- Three-minute video: `[UNPROVED URL]`
- Evidence appendix: `[PRIVATE JUDGE-SAFE LOCATION OR N/A]`

External users, revenue, expenses, project identity, deployment revision, live URL, and video remain unresolved evidence gates wherever their markers remain above. Do not replace a marker with a fixture result, inference, or invented value.
