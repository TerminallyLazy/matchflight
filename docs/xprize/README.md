# MatchFlight EvidenceOps — Build with Gemini XPRIZE workbench

Status: implementation candidate, not yet a competition submission or deployed Google Cloud proof.

MatchFlight EvidenceOps helps small businesses find every AI-generated output that should be withdrawn when a source changes. Gemini on Vertex AI proposes a bounded dependency map. MatchFlight then performs ID validation, topology validation, revision ordering, and direct/transitive retraction in deterministic code. The system has no signing, settlement, custody, payment, or financial authority.

## Current proof

- Generic evidence-revision core with deterministic SHA-256 receipts.
- Gemini mapper implemented with the current `@google/genai` SDK and structured JSON output.
- Explicit local fixture mapper; production does not silently fall back to it.
- Server-only EvidenceOps UI mounted separately from MatchFlight's immutable static public proof.
- Same-origin API boundary, optional bearer capability, 1 MiB request cap, bounded field lengths, and a 12-output maximum.
- A 50-second application deadline aborts local waiting and prevents deterministic revision work from continuing after timeout; the SDK signal does not guarantee cancellation of provider-side work or charges.
- Structured operation records contain digests, provenance, counts, latency, and token usage—not submitted source text.
- A three-artifact synthetic remediation workspace for the committed renewal demo, plus operator attestation for custom workflows; the bounded closeout explicitly distinguishes demo verification from external-system evidence.
- Container and guarded Cloud Run deployment script.

## Run the explicit local fixture

```bash
npm ci
npm run dev:evidenceops
```

Open `http://127.0.0.1:4176/evidenceops/`. The runtime badge must read `LOCAL FIXTURE · DETERMINISTIC`; local fixture results are not evidence that Gemini or Google Cloud ran.

## Run against Vertex AI

Authenticate with Application Default Credentials, enable Vertex AI in a purpose-specific Google Cloud project, and run:

```bash
GOOGLE_CLOUD_PROJECT=your-purpose-specific-project \
GOOGLE_CLOUD_LOCATION=us-central1 \
npm run build

GOOGLE_CLOUD_PROJECT=your-purpose-specific-project \
GOOGLE_CLOUD_LOCATION=us-central1 \
node dist/cli.js serve-evidenceops
```

Before a run, the runtime badge reports only that Vertex AI is configured. After a successful run, it changes to `VERTEX AI COMPLETED`. The returned `mapper` object must report `google-vertex-ai`, `vertex-ai`, and the configured Gemini model before recording submission evidence.

## Cloud Run gate

The deployment script refuses to infer a project or runtime identity. Before running it:

1. Create or select a purpose-specific project with billing.
2. Enable Cloud Run, Cloud Build, Artifact Registry, and Vertex AI APIs.
3. Create a dedicated runtime service account. Grant it only application permissions: `roles/aiplatform.user` and, when the bearer capability is stored in Secret Manager, `roles/secretmanager.secretAccessor` scoped to that named secret. Do not grant Cloud Run or Cloud Build deployment roles to the runtime identity.
4. Configure the separate identity that runs `gcloud run deploy --source .` with the current source-build/deploy roles (including `roles/run.sourceDeveloper` and `roles/serviceusage.serviceUsageConsumer`) and `roles/iam.serviceAccountUser` on the dedicated runtime service account. Configure the Cloud Build service account separately under Google's source-deploy guidance; do not reuse the runtime identity as the deployer or builder.
5. Decide deliberately whether the time-bounded demo is public. The default is authenticated. A public deployment fails closed unless `MATCHFLIGHT_EVIDENCEOPS_SECRET` names a Secret Manager secret for the app's bearer capability.
6. Before any public window, configure purpose-specific Vertex AI quota controls and billing alerts, keep the bearer secret out of the repository, and plan a prompt rotation or shutdown time. The application's `AbortSignal` bounds the HTTP wait but, per the Google GenAI SDK contract, does not cancel provider-side work or guarantee that usage stops being billable.

```bash
MATCHFLIGHT_GCP_PROJECT=your-purpose-specific-project \
MATCHFLIGHT_RUNTIME_SERVICE_ACCOUNT=matchflight-runtime@your-purpose-specific-project.iam.gserviceaccount.com \
MATCHFLIGHT_PUBLIC_DEMO=false \
./scripts/deploy-evidenceops-cloud-run.sh
```

Do not treat a successful local build or fixture run as completion of this gate.

After deploying an authorized purpose-specific revision, verify that exact HTTPS endpoint before treating it as live proof. A protected public revision requires `MATCHFLIGHT_EVIDENCEOPS_TOKEN`; load it into the operator environment from the approved secret channel, never from a committed file or a command-line value:

```bash
export MATCHFLIGHT_EVIDENCEOPS_BASE_URL=https://your-cloud-run-revision-url
# Load MATCHFLIGHT_EVIDENCEOPS_TOKEN from the approved secret channel in this shell.
npm run verify:evidenceops-deployment
npm run test:browser:evidenceops
```

The verifier requires configured `google-vertex-ai` health metadata, a region and deployment revision, and one exact completed live sample with the bounded authority contract. It prints a sanitized proof containing identifiers, model metadata, counts, reason codes, and authority values—never the original or corrected source. The remote browser command keeps Pixel 5 read-only, then uses the desktop editor's password field for exactly one protected live request; remote traces, screenshots, and videos are disabled. Add the verified Cloud Run URL to Devpost only after both commands pass against it. These are commands to run at the external gate, not evidence that the gate has already passed. GitHub Pages remains the static MatchFlight overview and must not be presented as the live EvidenceOps endpoint.

Fixture output is useful for local deterministic testing, but it is never Gemini execution or Cloud Run deployment proof.

## Submission evidence still required

- Owner attestation for the new-business eligibility boundary.
- A real Vertex AI run and Cloud Run revision URL in the purpose-specific project.
- Sanitized Cloud Logging excerpts proving Gemini model provenance, request counts, latency, and token usage.
- Real external customer interactions, usage, revenue, and expenses entered in the ledgers under `docs/xprize/evidence/`.
- A final public demo captured from the deployed revision.
- Submission text reconciled to actual evidence; all `[UNPROVED]` markers resolved or disclosed.

External users, revenue, expenses, Google Cloud project identity, deployment revision, live URL, and final video remain evidence-gated until their primary records exist. Do not infer any of them from local fixtures, a successful build, or this implementation candidate.

Competition references: [challenge page](https://xprize.devpost.com/), [rules](https://xprize.devpost.com/rules), and [FAQ](https://xprize.devpost.com/details/faq).

See also the [lean plan](lean-plan.md), [eligibility ledger](eligibility-ledger.md), [submission draft](submission-draft.md), [three-minute demo script](demo-script.md), and [logging contract](logging-and-metrics.md).
