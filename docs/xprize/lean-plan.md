# Lean business plan — MatchFlight EvidenceOps

## Executive thesis

Small businesses are beginning to let AI draft customer messages, update CRM records, produce forecasts, and coordinate workflows. Those outputs often copy or depend on the same mutable policy, price, schedule, or status. When the source is corrected, teams lack a reliable way to identify the entire downstream blast radius. MatchFlight EvidenceOps sells decision-integrity infrastructure: Gemini maps the likely dependencies; deterministic code validates and retracts affected outputs.

The initial category fit is **Small Business Services**. The wedge is a fixed-scope evidence-integrity implementation for an AI-enabled operation, followed by a lightweight managed service or API subscription. This plan makes no claim of current customers or revenue; those must be demonstrated in the evidence ledger.

## Customer and job to be done

Primary early customer: a 5–100 person company or automation agency running multi-step AI workflows across email, CRM, support, quoting, or forecasting.

Core job: “When a policy or fact changes, show me which automated decisions relied on the old version, withdraw the affected outputs, and give me a record I can inspect.”

The urgent pain is not generic model accuracy. It is the operational cost of a correction that arrives after AI outputs have already propagated.

## Product

EvidenceOps accepts four bounded inputs:

1. a workflow and source key;
2. the original and corrected source text;
3. a list of downstream output candidates; and
4. an optional deployment access capability.

Gemini on Vertex AI returns structured JSON that marks direct source dependencies and parent-output links. MatchFlight rejects unknown IDs, omissions, duplicates, self-links, unknown parents, and cycles. Its revision tracker then emits a reproducible receipt and retracts direct and transitive dependents. Source text is processed in memory and excluded from application operation records.

This split is the differentiator: model intelligence handles semantic mapping; authority and correction enforcement remain outside the model.

## Offer and pricing hypothesis

- **Evidence integrity sprint — $1,500 fixed scope:** map one customer workflow, reproduce one correction cascade, deliver a runnable regression fixture and remediation memo. A request authorizes no payment; work begins only after a human-approved SOW and invoice.
- **Team service — hypothesis, $199–$499/month:** hosted checks, receipt retention, operation analytics, and a bounded workflow allowance.
- **Agency/API plan — hypothesis, usage plus platform fee:** multi-client tenancy, exportable receipts, and customer-managed retention.

Only the fixed-scope offer is ready to test. Subscription prices are discovery hypotheses, not booked or observed revenue.

## Go-to-market experiment

Start with owner-led, evidence-first outreach to automation agencies, fractional operations leaders, and AI-enabled service firms. Avoid broad cold-email volume. Each outreach message should point to the deployed correction demo and ask for one sanitized workflow that has suffered—or could suffer—a policy, price, or status correction.

Four-week experiment:

- Week 1: deploy the real Gemini/Cloud Run path and recruit five design-partner conversations.
- Week 2: run three sanitized workflow checks and record objection/problem evidence.
- Week 3: ask qualified prospects for the fixed-scope sprint; do not count interest as revenue.
- Week 4: deliver the first paid sprint if contracted, measure time-to-map and affected-output recall, and decide whether to continue, narrow, or stop.

## Metrics and evidence discipline

Primary funnel: qualified external contacts → sanitized workflows submitted → successful checks → SOWs sent → human-approved paid engagements.

Product metrics: map validation pass rate, cycle/unknown-ID rejection rate, affected outputs per correction, end-to-end latency, token usage, and operator-confirmed false-positive/false-negative findings.

Business evidence: dated contact records, consent-safe user identifiers, invoices, processor receipts, and Google Cloud invoices. No fabricated test rows enter the submission totals. Internal team runs are labeled internal and excluded from external-user counts.

## Costs and operations

The service is intentionally small: one Cloud Run container, Vertex AI Gemini inference, Cloud Logging, and optional Secret Manager. Cap maximum instances and output tokens during the hackathon. Maintain a purpose-specific project and budget alert so unrelated products and expenses do not contaminate the evidence.

The operator remains responsible for obtaining permission to submit source text and for selecting retention. The current implementation retains no source text at the application layer; Google Cloud service processing and logging settings must be documented from the deployed project before customer use.

## Risks and mitigations

- **Incorrect or prompt-influenced model map:** source fields are labeled untrusted and isolated from the mapper instruction; strict structural validation catches invalid graphs but cannot prove semantic completeness. Require operator review for consequential workflows and measure misses against customer-labeled ground truth.
- **Sensitive data:** accept only public or sanitized inputs during the hackathon; keep raw text out of application logs; add an enterprise retention design only after discovery.
- **Cost abuse:** authenticated Cloud Run by default, optional bearer capability, bounded inputs, output-token cap, concurrency/max-instance limits, and a time-bounded public demo decision.
- **Authority creep:** hard-code `financialAuthority: false`; no signing, settlement, custody, wallet, or payment execution paths.
- **Eligibility/claim risk:** disclose pre-existing MatchFlight lineage, maintain dated evidence ledgers, and preserve `[UNPROVED]` labels until primary evidence exists.

## Decision gate

Continue beyond the hackathon only if at least three external prospects provide concrete correction workflows and at least one demonstrates willingness to pay through a signed SOW or completed payment. Otherwise narrow the segment/problem or stop; demo enthusiasm alone is insufficient.
