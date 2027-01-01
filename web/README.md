# Server-hosted web applications

## Overview

The Node server redirects `/evidenceops` to `/evidenceops/` and serves the application from `web/evidenceops/`. Requests for `/evidenceops/fonts/…` use `public/fonts/` instead. The runtime image copies both trees, but the static Pages bundle contains only reviewed `public/` assets. `[src/server.ts:startServer]` `[Dockerfile:COPY]` `[scripts/verify-public-surface.mjs:PUBLIC_SURFACE_ALLOWLIST]`

## Subdirectories & Boundaries

- [EvidenceOps](./evidenceops/README.md) owns the workflow editor, streamed progress, cascade display and operator closeout. It checks the same-origin runtime before submitting a workflow. The server validates the proposed dependencies and decides which outputs to retract. `[web/evidenceops/evidenceops.js:checkRuntime]` `[web/evidenceops/evidenceops-client.js:runEvidenceOpsRequest]` `[src/evidence-ops.ts:runEvidenceOps]`
- Treat files under `web/evidenceops/` as downloadable, including its README. The static handler serves existing files under the mount, not just files linked by the page. Keep private notes and credentials outside the served tree. `[src/server.ts:serveStatic]` `[src/server.ts:startServer]`
