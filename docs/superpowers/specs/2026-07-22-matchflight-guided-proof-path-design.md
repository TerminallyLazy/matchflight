# MatchFlight EvidenceOps Guided Proof Path Design

**Date:** 2026-07-22

**Status:** Approved design; implementation not started

**Target repository:** `TerminallyLazy/matchflight`

**Target branch:** `codex/xprize-evidenceops`

**Primary deployment:** Purpose-specific Cloud Run service using Gemini through Vertex AI

## Summary

MatchFlight EvidenceOps already has a strong deterministic core, a bounded Gemini mapper, a working operator form, and an inspectable correction receipt. The next improvement is not a broader product or a decorative redesign. It is a judge-first guided proof that makes the product's value and authority boundary understandable within one live run, while removing the largest input friction for operators.

The default experience uses a preloaded renewal-pricing correction. A judge starts a live Vertex AI check with one action, sees truthful completed stages, then watches the validated dependency graph retract direct and transitive outputs in causal order. The result resolves into a machine receipt and a clear account of what Gemini proposed versus what MatchFlight deterministically validated and enforced. After the first success, a structured workflow editor lets an operator try a custom case without learning pipe-delimited syntax.

The live Vertex path is primary. A deterministic fixture remains available only through an explicit user choice after a live failure or from a clearly labeled secondary control. The interface never switches modes silently and never presents fixture output as Google Cloud evidence.

## Current baseline

The existing EvidenceOps branch provides:

- the `evidenceops-request/v1` bounded request contract;
- a Gemini mapper using the current `@google/genai` SDK through Vertex AI;
- deterministic validation for identities, complete candidate coverage, parent links, and graph cycles;
- correction-aware revision tracking and transitive output retraction;
- `evidenceops-result/v1` with mapper provenance, validated dependencies, revision identities, authority fields, and a reproducibility receipt;
- a same-origin Node.js API and lightweight browser UI;
- a sanitized local fixture mode;
- operation logging that excludes submitted source text;
- guarded Cloud Run packaging and deployment documentation.

The current experience is technically credible but form-first. Its pipe-delimited downstream-output field makes the first action feel like configuration, the result appears as a list rather than a causal event, and a judge must read substantial copy before the product's central proof becomes intuitive. The GitHub Pages surface is a static MatchFlight overview; it is not the live EvidenceOps API.

## Goals

1. Let a judge understand the problem, runtime mode, and primary action within ten seconds.
2. Start the preloaded live Vertex AI scenario with one action.
3. Make the distinction between Gemini's semantic proposal and MatchFlight's deterministic authority visually unmistakable.
4. Turn the validated correction cascade into the memorable proof moment.
5. Let an operator create a custom bounded workflow without special text syntax.
6. Preserve work and provide an honest recovery path when the live model or deployment fails.
7. Produce submission evidence that visibly proves the deployed revision, model path, sanitized logging boundary, and final receipt.

## Non-goals

This design does not add:

- accounts, teams, saved workflow history, or a persistent customer database;
- artifact upload or arbitrary document ingestion;
- billing, checkout, wallet, signing, settlement, custody, or financial authority;
- automatic model-to-fixture fallback;
- an editable dependency graph that can override deterministic validation;
- a second full operator application separate from the guided experience;
- claims of external users, revenue, expenses, or live Gemini use without primary evidence;
- a final competition video before the purpose-specific Cloud Run path is verified.

## Audience and priority

The primary audience is a hackathon judge evaluating whether Gemini is necessary, whether the application does more than wrap a chat model, and whether the proof is live and trustworthy.

The secondary audience is a small-business operator or agent builder testing how a corrected policy, price, schedule, or status affects downstream AI outputs.

Judge comprehension takes priority. Operator usability is included where it strengthens the proof and supports a credible next action; it does not expand into workflow management.

## Approaches considered

### 1. Guided proof path — selected

A preloaded story, one live action, truthful stages, a causal correction cascade, a receipt, and then a structured custom editor. This creates the strongest judge journey while reusing the current engine and result contract.

### 2. Refined operator cockpit

Improve the current form-first screen with structured inputs, stronger errors, and a graph. This has lower presentation risk but leaves the central value slower to understand.

### 3. Separate demo surface and full workspace

Build a polished judge demonstration and a distinct operator workspace with history and imports. This has a strong long-term product shape but exceeds the focused hackathon scope.

## Emotional arc

The experience follows the hierarchy of functional, reliable, usable, and pleasurable needs in that order.

| Journey phase | Target emotion | Design lever |
| --- | --- | --- |
| First encounter | Curious and welcomed | One plain-language promise, visible live-mode status, and a preloaded scenario |
| Start | Confident | One primary action and a compact explanation of the model-versus-enforcement boundary |
| Live run | Reassured | Truthful completed milestones rather than simulated progress |
| Correction cascade | Clear and impressed | A causal source-to-output retraction sequence built only from the validated result |
| Receipt | Accomplished | A concise outcome, provenance, reason codes, privacy boundary, and downloadable record |
| Custom workflow | Capable | An editable sample, structured rows, and inline recovery instead of special syntax |
| Failure | Supported, not blamed | Preserved input, stage-specific explanation, retry, edit, and explicit fixture choices |

The correction cascade is deep delight: it makes a complex causal result effortless to understand. Decorative celebration, sound, confetti, and playful error copy are excluded.

## Experience architecture

The application remains one focused browser surface with six explicit states.

### 1. Checking

The page checks the same-origin health endpoint. The runtime banner says `Checking live service` and does not imply that a model call has succeeded.

### 2. Ready

The first screen contains:

- the promise: **See every AI decision a corrected fact should change.**
- a compact renewal-pricing sample showing 15% corrected to 10%;
- a three-part trust strip: **Gemini maps → MatchFlight validates → correction retracts**;
- a runtime banner that says `Vertex AI configured` with the configured model when health reports the live mapper;
- the primary action **Run live evidence check**;
- the secondary action **Build your own workflow**.

`Vertex AI configured` is a configuration statement, not proof of a completed live call. Only a successful result may change the label to `Vertex AI completed` and show the resolved model version.

If health reports that the live mapper is not configured, the primary action becomes **Retry live service**. The page may offer **Run labeled fixture** as a secondary action when the deployment explicitly enables the fixture endpoint, but it may not present a disabled live-run button as if the user caused the problem.

### 3. Running

The guided screen reports completed server milestones:

1. request accepted;
2. Gemini mapping completed;
3. graph validation completed;
4. source revision applied.

The interface never advances a milestone on a timer. It may show an indeterminate activity indicator for the currently running stage.

### 4. Cascade

After the terminal completed event supplies an `evidenceops-result/v1` result, the interface:

1. highlights the original and corrected source as a concise diff;
2. reveals direct source-dependent outputs;
3. retracts transitive dependents in topological layers;
4. resolves all nodes to their final validated status.

The cascade can be skipped. Reduced-motion users receive immediate state changes and the same ordered status information without spatial animation.

### 5. Complete

The result resolves into:

- the retracted-output count and workflow identity;
- the validated dependency graph;
- a `Who did what` boundary separating Gemini from deterministic enforcement;
- configured and resolved mapper provenance;
- decision, reason codes, authority scope, privacy fields, and receipt hash;
- **Download receipt** as the primary follow-up;
- **Try your own workflow** and **Run sample again** as secondary follow-ups.

### 6. Editing or error

The structured editor replaces the guided sample details without navigating to a separate product. An error state preserves the active sample or custom workflow and displays recovery actions in context.

## Browser component boundaries

The current lightweight HTML, CSS, and browser JavaScript stack remains. The existing browser logic is divided by responsibility rather than replaced with a framework.

### Guided experience controller

Owns the state machine and permitted transitions:

```text
checking → ready
ready → running
ready → editing
editing → running
running → cascade
cascade → complete
running → error
error → running
error → editing
error → running (fixture mode), only after explicit selection
complete → editing
complete → running
```

It prevents duplicate submissions, cancels an active request when the user explicitly leaves it, and ignores events from stale operation IDs.

### Runtime proof banner

Consumes the health response before a run and the result mapper after a run. It displays:

- configured provider, mode, and model;
- Cloud Run revision when the deployment supplies it;
- `configured` before a model call;
- `completed` only after the matching result arrives;
- a persistent, visually distinct fixture label for fixture operations.

### Scenario view

Shows the preloaded source correction and three candidate outputs in readable language. It allows details to be inspected before the run without forcing form entry.

### Structured workflow editor

Produces the existing `EvidenceOpsRequest` shape. It contains:

- workflow name;
- source key;
- original source;
- corrected source;
- one to twelve output rows.

Each output row has output ID, kind, and summary fields plus remove and move controls. Move controls work with pointer and keyboard input. The editor enforces the existing length, identifier, uniqueness, and source-difference constraints before submission. Server validation remains authoritative.

Opening the editor from the guided result copies the sample into editable structured fields rather than presenting a blank state. **Clear workflow** intentionally resets it. A newly added output row defaults its kind to `agent-output` while leaving its identity and summary for the operator to supply.

### EvidenceOps API client

Owns health checks, JSON and streaming requests, authorization headers, cancellation, NDJSON parsing, sequence validation, and translation of terminal failures into typed UI errors. Access tokens remain in memory and are never written to browser storage.

### Cascade renderer

Consumes only `evidenceops-result/v1`. It uses `dependsOnSource` and `parentOutputIds` from the validated output records to calculate presentation layers. It never renders raw or rejected Gemini proposal edges.

### Receipt view

Consumes the final result without deriving new decisions. It renders the existing receipt and authority fields, sanitized operation metadata, and the downloadable JSON result.

## API and server design

### Backward-compatible JSON path

`POST /api/evidenceops` continues to return the existing JSON result by default. Existing clients and tests do not need to adopt streaming.

### Guided progress stream

When the request sends:

```text
Accept: application/x-ndjson
```

the same endpoint responds with newline-delimited `evidenceops-event/v1` records. Every event contains:

- `formatVersion`;
- a server-generated `operationId` stable for the entire attempt;
- a strictly increasing `sequence` beginning at 1;
- `occurredAt`;
- `type`;
- type-specific sanitized metadata.

The legal successful sequence is:

```text
request.accepted
mapper.completed
graph.validated
revision.applied
run.completed
```

`run.completed` is terminal and contains the complete `evidenceops-result/v1` result. A failed stream emits `run.failed` exactly once as its terminal event. The failure event contains the operation ID, failed stage, public reason code, retryable flag, and mapper descriptor. It contains no source text, proposed dependency edges, credentials, stack trace, or prompt content.

Origin, authorization, content-type, request-size, JSON parsing, and request-contract validation failures return the existing bounded JSON error response before an NDJSON stream begins. `request.accepted` therefore means the bounded request contract has passed. Once the server sends NDJSON headers and `request.accepted`, it must emit exactly one terminal `run.completed` or `run.failed` event before ending the response. A retry always receives a new operation ID.

The server emits milestones only after the corresponding operation succeeds. `mapper.completed` may include mapper provenance and usage counts but not the unvalidated dependency map. `graph.validated` may include candidate and validated edge counts. `revision.applied` may include the retracted-output count.

The NDJSON parser rejects malformed JSON, unsupported versions, duplicate or skipped sequence numbers, events after a terminal event, illegal stage order, and operation-ID changes. Such a protocol failure becomes a fail-closed UI error.

### Progress observer boundary

The EvidenceOps orchestrator accepts an optional progress observer. JSON callers omit it. Streaming callers use it to emit milestones from the same execution path; the server does not duplicate mapping, validation, or revision rules merely to report progress.

### Explicit fixture path

The deployed application exposes fixture execution only when the operator enables it in deployment configuration. The explicit endpoint is:

```text
POST /api/evidenceops/fixture
```

It applies the same origin, content-type, request-size, input-contract, and optional access-token checks as the live endpoint. It uses the existing deterministic fixture mapper and returns or streams the same public contracts with mapper mode `fixture`. The live endpoint never catches an error and invokes this endpoint internally.

## Correction cascade design

The graph begins with the source revision and arranges candidate outputs in validated topological layers.

- Direct source dependents occupy the first output layer.
- An output whose parents are all in earlier layers occupies the next available layer.
- Retracted nodes use the existing reserved retraction red and the word `RETRACTED`.
- Unaffected nodes remain visible with the word `UNAFFECTED`; they do not disappear from the proof.
- Every edge is derived from the final result's validated `dependsOnSource` and `parentOutputIds` fields.

The normal-motion sequence highlights the source correction, then direct dependents, then each transitive layer. The total animation target is under 1.5 seconds for the maximum twelve-output graph. A **Show final state** control ends the animation immediately. The receipt download control becomes available as soon as `run.completed` arrives, even while the optional cascade animation is finishing.

For long custom sources, the result shows the changed spans with bounded surrounding context and provides explicit expand controls for the complete original and corrected values. The browser does not ask the model to summarize or reinterpret the source diff.

For zero-impact results, the source diff remains visible and the graph resolves to `0 outputs affected`. This is a successful validated outcome, not an error or an empty state.

## Reliability and recovery

### Preflight states

The health response distinguishes:

- EvidenceOps not configured;
- live Vertex mapper configured;
- fixture-only development server;
- health request unavailable.

Health does not make a background Gemini call. Therefore it must not claim `live verified`. The first successful live result is the proof that the configured path completed.

### Error categories

The UI maps failures into bounded categories:

- invalid local input;
- rejected request contract;
- unsafe or invalid mapper proposal blocked by MatchFlight;
- authentication or deployment configuration failure;
- Vertex quota, timeout, or provider failure;
- network interruption or cancellation;
- malformed progress stream;
- unexpected server failure.

An unsafe dependency proposal uses the message **MatchFlight blocked a proposal that did not pass deterministic validation**. It does not blame the operator or imply that a correction occurred.

### Recovery actions

A failed live run preserves all input and offers, in order:

1. **Retry live run**;
2. **Edit workflow**;
3. **Run labeled fixture**, when fixture execution is enabled.

Fixture selection requires a user action. The runtime badge, progress copy, result provenance, receipt metadata, and downloadable JSON all continue to identify fixture mode. Returning to the live mode requires another explicit live-run action.

### Failure records

No success receipt or cascade appears unless graph validation and revision application both complete. A failed operation may expose a sanitized diagnostic record containing its operation ID, stage, public reason code, retryable flag, and mapper descriptor. It is not called a correction receipt.

## Accessibility and interaction quality

- All actions and structured rows are keyboard operable.
- Reordering provides explicit move-up and move-down controls in addition to pointer interaction.
- Focus moves to the active error, cascade heading, or completed outcome as appropriate.
- Progress, failures, mode changes, and completion use polite live-region announcements; urgent blocking errors use assertive announcements sparingly.
- Color is never the sole status signal.
- Text and controls meet WCAG AA contrast at supported sizes.
- `prefers-reduced-motion` disables spatial transitions and staged animation while retaining the ordered explanation.
- The cascade provides a visible skip control.
- Mobile presentation preserves the source-to-output order rather than compressing the graph into unreadable columns.
- Loading animation communicates activity and stage; it is not ornamental.

## Privacy, security, and authority boundaries

The existing input and authority boundaries remain requirements:

- public or sanitized inputs only during the competition;
- request bodies bounded to the existing one-mebibyte server limit;
- one to twelve downstream outputs;
- no source text, credentials, authorization headers, or prompt content in application operation logs;
- access tokens retained only in browser memory;
- same-origin enforcement for live and fixture endpoints;
- no signing, settlement, custody, fund movement, or financial authority;
- receipt hashes described as unkeyed reproducibility digests, not signatures or independent proofs.

The streamed events follow the same logging boundary. Progress reporting must not become a side channel for raw input or rejected model content.

## Deployment and submission proof

The live EvidenceOps application is deployed to a purpose-specific Cloud Run service using a dedicated runtime service account and Vertex AI through Application Default Credentials. The deployment must use bounded concurrency, maximum instances, request size, model output tokens, and timeout settings already established by the XPRIZE deployment workbench.

The health response may expose a sanitized Cloud Run revision identifier and configured region when available. It does not expose project secrets, service-account credentials, or access tokens.

GitHub Pages remains the static MatchFlight overview or a clearly labeled static fixture. It is not listed as the live Vertex EvidenceOps endpoint. Once the Cloud Run deployment is verified, Devpost's `Try it out` links should distinguish:

- the live EvidenceOps Cloud Run URL;
- the source branch or immutable commit;
- the existing static MatchFlight overview, if it remains useful.

The three-minute competition recording uses the exact verified Cloud Run revision. It shows:

1. the configured Vertex runtime banner;
2. one live guided sample run;
3. mapper completion followed by deterministic validation;
4. the direct and transitive correction cascade;
5. the receipt, mapper provenance, and zero-authority fields;
6. a sanitized Cloud Logging entry with no source text.

The recording does not use the fixture as evidence of Gemini or Google Cloud use.

## Testing strategy

### Unit tests

- guided state-machine transitions and illegal-transition rejection;
- structured-row creation, removal, movement, limits, identifier validation, and uniqueness;
- NDJSON chunk handling across arbitrary byte boundaries;
- event version, operation ID, sequence, order, and terminal validation;
- cascade topological layering and deterministic display order;
- zero-impact presentation;
- mode labels and explicit fixture-selection state;
- reduced-motion behavior.

### Contract tests

- `evidenceops-event/v1` schemas for every event type;
- successful and failed terminal sequences;
- JSON response compatibility when NDJSON is not requested;
- absence of raw source text and credentials from events and failure records;
- mapper provenance consistency across health, events, result, and operation log;
- live and fixture endpoint authority fields remain `data_use_only` with financial authority false.

### Integration tests

- successful Vertex-shaped mapper response through streamed completion;
- stream delivery through the same response path and buffering behavior used by Cloud Run;
- provider timeout and retry;
- invalid structured model output;
- invented, missing, duplicate, self-referential, unknown-parent, and cyclic graph rejection;
- cancellation and stale-event suppression;
- explicit fixture run after a live failure;
- successful zero-impact result;
- operation logging for completion and failure without source text.

### Browser tests

- one-action guided sample at desktop and mobile viewport sizes;
- stage announcements and final focus placement;
- correction cascade and immediate skip;
- keyboard-only structured editing and reordering;
- reduced-motion result path;
- retry preserving all input;
- no silent fixture fallback;
- download receipt after completion;
- no browser console errors.

### Cloud Run acceptance

Before the experience is considered submission-ready, a sanitized evidence pack records:

- deployment URL, region, and revision;
- dedicated runtime identity boundary;
- configured and resolved Gemini model identifiers;
- at least one complete live guided run;
- the matching application operation record and Cloud Logging entry;
- absence of submitted source text in application logs;
- the final downloadable receipt;
- desktop and mobile browser verification against the deployed revision.

## Acceptance criteria

The design is implemented successfully when all of the following are true:

1. A new visitor can identify what changes, what Gemini does, and what MatchFlight enforces from the first screen.
2. The preloaded live scenario starts with one primary action.
3. Progress reflects completed server milestones rather than timers.
4. The cascade renders only the final validated graph and orders direct before transitive retractions.
5. The receipt is available immediately after completion and preserves existing authority fields.
6. A custom workflow can be created entirely through structured controls.
7. Live failure preserves input and never switches to the fixture without explicit selection.
8. Fixture mode remains obvious in every visible and machine-readable result surface.
9. Automated tests pass across unit, contract, integration, and browser layers.
10. The verified Cloud Run evidence pack and three-minute live demo prove the exact deployment used for submission.

## Delivery order

### Phase 1 — functional and reliable

- event contract and backward-compatible stream negotiation;
- server progress observer;
- explicit fixture endpoint;
- browser state machine and API client;
- fail-closed recovery and provenance labels.

### Phase 2 — usable

- guided sample hierarchy;
- structured workflow editor;
- accessible progress and error states;
- responsive layout and keyboard behavior.

### Phase 3 — pleasurable

- validated graph renderer;
- short causal correction cascade;
- polished completion transition and receipt handoff;
- reduced-motion and skip behavior.

### Phase 4 — external proof

- purpose-specific Cloud Run deployment;
- sanitized live-run and logging evidence;
- deployed desktop and mobile verification;
- final three-minute recording;
- Devpost live URL update.

No phase may use presentation polish to waive a functional, reliability, privacy, or deployment gate.

## Fixed design decisions

- The selected approach is the guided proof path.
- Live Vertex AI is primary; fixture mode is an explicit fallback.
- The first experience is a preloaded guided sample.
- Custom input uses structured output rows.
- The memorable proof moment is a validated correction cascade.
- There is no automatic fallback.
- The browser remains lightweight and framework-free.
- The existing JSON endpoint remains compatible.
- Streamed progress contains no unvalidated dependency edges.
- GitHub Pages is not represented as the live Vertex EvidenceOps service.
