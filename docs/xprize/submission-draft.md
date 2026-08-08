# Submission draft — evidence-gated

Every bracketed marker is unresolved. Do not paste this into Devpost until it matches primary evidence.

## Project name

MatchFlight EvidenceOps

## One-line description

Gemini maps which submitted AI outputs may depend on a corrected business fact; MatchFlight validates the chain, flags the affected work, and guides a human closeout.

## The problem

Small businesses increasingly use AI to draft renewal emails, update CRM notes, and roll values into forecasts. One policy or pricing fact can spread through several agents and tools. When that fact is corrected, a team may fix the first visible mistake but leave outdated work elsewhere. The business needs a practical answer to two questions: what can no longer be trusted, and has a person resolved every affected item?

## What we built

MatchFlight EvidenceOps is a bounded evidence-correction workflow for AI-run small businesses. An operator supplies a workflow name, a source key, the original and corrected source, and up to twelve downstream output candidates.

Gemini `[LIVE MODEL ID UNPROVED]` on Vertex AI proposes a structured dependency map. MatchFlight then takes over outside the model. It rejects invented IDs, omitted candidates, duplicate outputs, self-links, unknown parents, and graph cycles. A deterministic revision tracker records the source change, identifies direct and transitive dependents within the submitted candidate set, marks them retracted, and returns a SHA-256 reproducibility receipt.

The committed renewal example includes an internal synthetic workspace with an email, CRM note, and forecast. An operator applies the corrected demo versions, MatchFlight checks each artifact against the exact corrected sandbox state, and a closeout becomes available only when all affected artifacts pass. The closeout says `syntheticArtifacts: true` and `customerPilot: false`. Custom workflows retain a human correction queue: MatchFlight does not edit or claim to verify external systems.

The model cannot sign, settle, custody, move funds, or grant financial authority. The application operation log contains request digests, mapper provenance, counts, latency, and token usage; it excludes the submitted source text.

## Why Gemini

Dependency mapping is semantic. A rigid keyword system cannot reliably determine whether “included renewal value” depends on a pricing policy, or whether an account note feeds a forecast. Gemini handles that interpretation and returns bounded structured JSON. MatchFlight handles the parts that should not be probabilistic: allowed identities, complete candidate coverage, topology, revision order, retraction, and authority constraints.

This is not a generic chat wrapper. The useful output is a validated evidence graph and machine-readable correction receipt.

## How the business operates with AI

`[UNPROVED LIVE OPERATION]` Gemini performs the semantic dependency-mapping step in the delivered evidence-integrity service. MatchFlight validates the proposal and produces the correction workspace. In the committed internal demo, a human repairs synthetic artifacts and MatchFlight verifies their bounded sandbox state. In a real workflow, a human performs remediation in the relevant business tools and attests to completion. The AI does not receive payment, signing, settlement, custody, or external write authority.

Before submission, replace this marker with evidence from the deployed service: live Gemini provenance, completed-run logs, a real external workflow, and the actual division of work observed during that engagement.

## Impact measurement

For each consented external workflow, measure time to produce the validated map, affected candidates found, customer-confirmed precision and misses against customer-labeled ground truth, and time from detection to human closeout. Business outcomes are external users, paying users, repeat workflows, arms-length revenue, and customer evidence that the check prevented or shortened manual correction work.

Current results remain `[EXTERNAL WORKFLOW IMPACT UNPROVED]`. Local fixtures, the internal synthetic workspace, team use, and automated tests do not count as customer impact.

## Google Cloud architecture

`[UNPROVED DEPLOYMENT]` The intended deployed path is a Node.js container on Cloud Run using Application Default Credentials to call Gemini through Vertex AI with the current `@google/genai` SDK. Cloud Logging receives one-line structured operation records, which Cloud Run parses as structured payloads. A dedicated service account has Vertex AI user access. Input and output sizes, model output tokens, container concurrency, and maximum instances are bounded.

Before submission, replace this paragraph with the actual project, region, Cloud Run revision, service-account boundary, model version, and sanitized log evidence. Do not claim a fixture run as Google Cloud use.

GitHub Pages is the static MatchFlight overview, not the live EvidenceOps endpoint. Add the exact Cloud Run URL to Devpost only after `npm run verify:evidenceops-deployment` passes against that deployment. A local or deployed fixture is never Gemini execution or Cloud Run proof.

## Business and traction

Category: Small Business Services.

The first offer is a $1,500 fixed-scope evidence-integrity sprint: map one workflow, reproduce a correction cascade, and deliver a runnable regression fixture plus remediation memo. A request authorizes no payment; work starts only after a human-approved SOW and invoice. Hosted-team and agency/API pricing remain hypotheses.

As of this draft, every required business-evidence field remains unresolved:

- Reporting method: `[REPORTING CUTOFF UTC UNPROVED]` and `[FX SOURCE AND ROUNDING POLICY UNPROVED]`. August values include only earned or incurred events through the cutoff; projections are excluded.
- Arms-length earned revenue: `[TOTAL REVENUE USD UNPROVED]`; monthly breakdown: `[MAY 2026 REVENUE USD UNPROVED]`, `[JUNE 2026 REVENUE USD UNPROVED]`, `[JULY 2026 REVENUE USD UNPROVED]`, and `[AUGUST 2026 REVENUE USD UNPROVED]`.
- Costs excluding marketing and customer acquisition: `[TOTAL COSTS USD UNPROVED]`; description: `[TOTAL COSTS DESCRIPTION UNPROVED]`.
- Marketing and customer-acquisition spend, including a verified zero when applicable: `[MARKETING AND CUSTOMER ACQUISITION SPEND USD UNPROVED]`.
- Related-party earned revenue, excluded from the arms-length total: `[RELATED-PARTY REVENUE USD UNPROVED]`.
- User evidence: `[INDIVIDUAL USER COUNT UNPROVED]`, `[USER TYPE BREAKDOWN UNPROVED]`, and `[CUSTOMER FEEDBACK OR TESTIMONIAL EVIDENCE UNPROVED]`.

Replace a marker only after its value reconciles to the dated ledgers and primary evidence references. Internal developers, automated tests, bots, and local fixture runs must not be counted as external users or Gemini usage.

## What the demo proves

`[UNPROVED LIVE DEMO]` The planned demo changes a renewal discount from 15% to 10%. Gemini proposes that a renewal email directly depends on the pricing policy and that an account note and forecast rollup depend transitively on that email. MatchFlight validates the graph and retracts all three candidates inside the check. The operator then corrects the three synthetic artifacts; MatchFlight verifies the bounded demo state and enables a closeout explicitly marked as non-customer evidence. The UI also shows source revisions, mapper provenance, deterministic decision, reason code, receipt digest, and zero financial authority.

The local fixture can demonstrate the deterministic experience, but the final video must use the deployed Vertex AI path and visibly identify the model mode. The internal sandbox may be completed in the video because its closeout truthfully identifies synthetic artifacts and `customerPilot: false`; do not present it as external user evidence.

The final three-minute recording must show, in order: configured runtime → one live sample → completed milestones → correction cascade → human correction queue → receipt → sanitized Cloud Logging. Project identity, deployment revision, live URL, and video stay evidence-gated until primary records and the deployment-verifier proof exist.

## Provenance and safety

MatchFlight's original correction-aware engine and static synthetic demonstration existed before this EvidenceOps branch and are disclosed as starting technology. The generic evidence workflow, Gemini mapper, server endpoint, UI, logging boundary, deployment packaging, and competition evidence pack are hackathon-specific work.

Inputs during the competition are restricted to public or sanitized material. The implementation stores only evidence digests in its in-memory tracker and excludes source text from its application operation logs. These statements do not replace a review of the deployed Google Cloud data-processing and logging configuration.

## Links

- Deployed demo: `[UNPROVED URL]`
- Source branch/commit: `[UNPROVED URL AND COMMIT]`
- Three-minute video: `[UNPROVED URL]`
- Evidence appendix: `[PRIVATE JUDGE-SAFE LOCATION OR N/A]`

External users, revenue, expenses, project identity, deployment revision, live URL, and video remain unresolved evidence gates wherever their markers remain above. Do not replace a marker with a fixture result, inference, or invented value.
