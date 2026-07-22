#!/usr/bin/env bash
set -euo pipefail

project="${MATCHFLIGHT_GCP_PROJECT:-}"
region="${MATCHFLIGHT_GCP_REGION:-us-central1}"
service="${MATCHFLIGHT_CLOUD_RUN_SERVICE:-matchflight-evidenceops}"
runtime_service_account="${MATCHFLIGHT_RUNTIME_SERVICE_ACCOUNT:-}"
gemini_model="${GEMINI_MODEL:-gemini-2.5-flash}"
public_demo="${MATCHFLIGHT_PUBLIC_DEMO:-false}"
enable_fixture="${MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE:-false}"
evidenceops_secret="${MATCHFLIGHT_EVIDENCEOPS_SECRET:-}"

if [[ -z "$project" ]]; then
  echo "MATCHFLIGHT_GCP_PROJECT must name the purpose-specific Google Cloud project." >&2
  exit 2
fi

if [[ -z "$runtime_service_account" ]]; then
  echo "MATCHFLIGHT_RUNTIME_SERVICE_ACCOUNT must name the least-privilege Cloud Run identity." >&2
  exit 2
fi

if [[ "$public_demo" != "true" && "$public_demo" != "false" ]]; then
  echo "MATCHFLIGHT_PUBLIC_DEMO must be true or false." >&2
  exit 2
fi

if [[ "$enable_fixture" != "true" && "$enable_fixture" != "false" ]]; then
  echo "MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE must be true or false." >&2
  exit 2
fi

if [[ "$public_demo" == "true" && -z "$evidenceops_secret" ]]; then
  echo "Public EvidenceOps deployments require MATCHFLIGHT_EVIDENCEOPS_SECRET to limit Vertex AI spend." >&2
  exit 2
fi

auth_flag="--no-allow-unauthenticated"
if [[ "$public_demo" == "true" ]]; then
  auth_flag="--allow-unauthenticated"
fi

gcloud projects describe "$project" --format='value(projectId)' >/dev/null

deploy_args=(
  run deploy "$service"
  --project "$project"
  --region "$region"
  --source .
  --service-account "$runtime_service_account"
  --set-env-vars "GOOGLE_CLOUD_PROJECT=${project},GOOGLE_CLOUD_LOCATION=${region},GEMINI_MODEL=${gemini_model},MATCHFLIGHT_ENABLE_EVIDENCEOPS_FIXTURE=${enable_fixture}"
  --cpu 1
  --memory 512Mi
  --concurrency 20
  --max-instances 3
  --timeout 60
  "$auth_flag"
)
if [[ -n "$evidenceops_secret" ]]; then
  deploy_args+=("--set-secrets=MATCHFLIGHT_EVIDENCEOPS_TOKEN=${evidenceops_secret}:latest")
fi

gcloud "${deploy_args[@]}"
