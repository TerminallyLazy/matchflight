# EvidenceOps logging and metrics contract

Cloud Run treats a one-line JSON message written to standard output as a structured log entry. EvidenceOps emits one such application record after each completed or failed run.

## Allowed fields

| Field | Purpose |
|---|---|
| `event` | `evidenceops.completed` or `evidenceops.failed` |
| `runId` | Correlates UI receipt, application log, and private evidence ledger |
| `requestDigest` | SHA-256 reproducibility digest of the bounded request; not a signature |
| `mapperProvider` | Distinguishes `google-vertex-ai` from the explicit local fixture |
| `mapperMode` | `vertex-ai` or `fixture` |
| `mapperModel` | Requested model ID |
| `resolvedModelVersion` | Provider-returned model version when available |
| `candidateOutputCount` | Number of bounded output candidates |
| `retractedOutputCount` | Number of deterministic direct/transitive retractions on success |
| `durationMs` | End-to-end server duration |
| token-count fields | Provider-returned prompt, candidate, and total token usage when available |
| `errorType` | Error class only; no raw exception message |
| authority fields | Fixed `rawCustomerTextLogged: false` and `financialAuthority: false` |

Workflow name, source key, original source, corrected source, output IDs, output summaries, bearer tokens, customer identifiers, and exception messages are excluded.

## Judge-safe completed-run query

Run only against the purpose-specific project:

```bash
gcloud logging read \
  'resource.type="cloud_run_revision" AND jsonPayload.event="evidenceops.completed" AND jsonPayload.mapperProvider="google-vertex-ai"' \
  --project=YOUR_PURPOSE_SPECIFIC_PROJECT \
  --freshness=30d \
  --order=asc \
  --format=json
```

Before sharing an export, inspect every field, remove unrelated platform metadata, and confirm it contains no source text or private identifier. Hash the sanitized export and record the opaque private evidence reference in `agent-run-ledger.csv`.

## Submission totals

- Count only `mapperProvider=google-vertex-ai` completed runs as Gemini runs.
- Exclude `mapperMode=fixture` from Google Cloud usage claims.
- Deduplicate by `runId`.
- Reconcile token totals to Cloud billing/usage evidence; application token counts are provider metadata, not invoices.
- Join to external-user evidence only through a controlled private mapping. The public application log intentionally has no customer identifier.
