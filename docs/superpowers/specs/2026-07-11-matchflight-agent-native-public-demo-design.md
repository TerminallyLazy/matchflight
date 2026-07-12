# MatchFlight Agent-Native Public Demo Design

**Date:** 2026-07-11

**Status:** Approved design; local implementation in progress, publication not verified

**Target repository:** `TerminallyLazy/matchflight`

**Target demo:** `https://terminallylazy.github.io/matchflight/`

## Purpose

Turn the existing local MatchFlight correction replay into a public, agent-native proof that makes one idea immediately understandable:

> Portable agent state is not necessarily valid state.

MatchFlight records the evidence behind an autonomous agent's provisional conclusion and deterministically retracts every dependent output when a source correction invalidates that evidence. The public experience must communicate this in less than one minute without implying a wager, official result, settlement decision, cryptographic proof, wallet capability, or financial authority.

The public artifact has two jobs:

1. Give agent builders an executable, machine-readable evidence-lineage primitive.
2. Give a technically sophisticated viewer a memorable visual demonstration backed by inspectable source artifacts.

## Audience

The primary audience is builders and investors thinking about autonomous-agent infrastructure, especially people who view agents as model-independent combinations of a shell, files, persistent state, and a recurring execution loop.

Secondary audiences are prediction-resolution engineers, protocol and security engineers, and TxLINE or prediction-market reviewers evaluating correction handling.

The experience is not designed for bettors, traders, market operators, or people seeking an official sports or market outcome.

## Product thesis

Autonomous agents need deterministic controls outside the model:

- **Before action:** a separate authority boundary constrains what an agent may consider doing.
- **After observation:** an evidence-lineage boundary determines which conclusions remain valid when source facts change.

MatchFlight is the hero proof of the second boundary. Sentinel Payment Boundary appears below the hero as a quieter second example of the same outside-the-model architecture. The opening experience must not make the two products co-equal.

## Approaches considered

### 1. Cinematic flight recorder — selected

One correction sequence occupies the first screen and carries the entire opening narrative. It is the fastest route to comprehension and the most memorable demonstration of causal retraction.

### 2. Analyst cockpit

A dense dashboard would expose more metrics and state at once. It would feel technically credible but require too much reading before the central idea lands.

### 3. Dual-product platform

Opening with MatchFlight and Payment Boundary together would communicate a broader company thesis. It would also split attention before either proof becomes concrete.

The selected design uses a cinematic first minute, then exposes the underlying machine artifacts and broader platform thesis.

## Core experience

### Opening hierarchy

- Eyebrow: **AGENT-NATIVE EVIDENCE INFRASTRUCTURE**
- Product role: **Flight recorder for autonomous decisions**
- Headline: **Portable state is not valid state.**
- Supporting line: **When reality changes, MatchFlight identifies every conclusion that must change with it.**

### Four-state replay

The deterministic replay moves through four immutable frames:

1. **Agent observed** — a synthetic TxLINE-shaped source event is recorded with its revision-specific identity.
2. **Agent inferred** — an apparent goal supports a provisional outcome and dependent agent outputs.
3. **Source corrected** — an amendment changes the underlying evidence without rewriting history.
4. **MatchFlight retracted** — direct and transitive dependent outputs are withdrawn with explicit reason codes.

The browser animates a retraction wave through the dependency graph, leaving an inspectable invalidation lineage. Animation never creates or mutates evidence state; it only changes which immutable frame is visible.

### Controls and completion

- Autoplay begins only after the public contract validates.
- Pause, previous, next, and replay controls remain visible.
- Keyboard users receive the same state order and content.
- `prefers-reduced-motion` disables spatial animation while preserving state changes and announcements.
- The complete journey must be understandable within 60 seconds and the primary distinction within 15 seconds.

### Final state

The final frame separates:

- observed source facts;
- provisional conclusions;
- withdrawn conclusions;
- unresolved facts;
- prohibited financial actions.

The closing line is:

> Autonomy without evidence lineage is accumulated error.

## Visual direction

The aesthetic is aircraft instrumentation combined with editorial data visualization.

- Near-black graphite forms the dominant field.
- Warm safety orange identifies active evidence.
- Cold evidence blue identifies stable observations and machine-readable artifacts.
- Red is reserved exclusively for correction, invalidation, and retraction.
- B612, a cockpit-legibility typeface, carries display and interface copy.
- A precise monospace face carries identifiers, commands, hashes, and reason codes.
- Required font assets are bundled with the static site; the public journey does not call a font CDN.
- Fine grid lines, trace marks, and restrained grain create depth without resembling generic crypto or AI artwork.
- There are no purple gradients, token imagery, trading charts, generic SaaS card grids, or decorative robots.

The memorable visual is a source-to-output trace that survives the correction while its invalidated branches turn red and retract.

## Agent-native identity

MatchFlight's canonical product surface is shell- and file-native. The browser is a derived observability layer, not a required execution environment.

The public repository must support a truthful repository-local command after installation and build:

```text
npm run build
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
```

The expected summary is machine-stable and human-readable:

```text
PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION
3 dependent agent outputs retracted
```

The implementation adds a package `bin` entry named `matchflight`. It must not claim npm publication unless that publication is separately completed and verified.

The public surface provides:

- stable JSON input and output contracts;
- explicit reason codes and revision-specific identities;
- a one-command deterministic replay;
- the raw synthetic fixture and generated receipt;
- `llms.txt`;
- a concise machine-readable capability contract at `.well-known/matchflight-agent.json`;
- a reproducibility checksum labeled as unkeyed and non-authenticating;
- no account, model vendor, MCP host, wallet, or graphical interaction requirement.

MCP may remain an optional discovery or transport surface elsewhere, but it is neither the MatchFlight headline nor a dependency of the replay.

## Architecture

### Source of truth

The existing deterministic MatchFlight engine remains the sole source of evidence and retraction state. Presentation code may not reproduce resolution rules, invent reason codes, or upgrade provisional evidence.

### Static generation

`generate:static-demo` runs the approved synthetic fixture through the engine and emits a versioned public contract containing:

- immutable frames;
- source and revision identities;
- evidence decisions;
- direct and transitive dependency edges;
- retraction reason codes;
- authority-boundary fields;
- a canonical reproducibility checksum.

Wall-clock timestamps, random identifiers, local paths, and environment-dependent values must not enter the canonical payload.

### Browser validation

The browser validates the version, frame order, required fields, identifiers, authority fields, and checksum before playback. It makes no market-resolution decision and performs no external data fetch.

### Interface components

- **Flight Recorder:** playback state, timing, stepping, reduced motion, and announcements.
- **Evidence Rail:** the exact source event and revision that support the visible frame.
- **Dependency Trace:** direct and transitive relationships between source evidence and agent outputs.
- **Retraction Wave:** a visual transition over already-generated retraction state.
- **Receipt Inspector:** raw machine frame, reason codes, checksum, and copyable reproduction command.
- **Authority Strip:** persistent data-use-only and non-financial boundaries.
- **Second Invariant:** a below-fold bridge to Sentinel Payment Boundary as the pre-action counterpart.

Each component consumes the validated public contract. None may call the engine or a live provider in the static deployment.

## Failure behavior

The public experience fails closed.

Missing, malformed, unsupported, out-of-order, authority-inconsistent, or checksum-mismatched public data produces an explicit **Evidence sequence unavailable** state. The page must not autoplay a partial sequence or fall back to hardcoded success copy.

The failure view exposes:

- the failed validation category;
- a safe link to the raw artifact when available;
- the repository-local regeneration command;
- no provisional or final market conclusion.

The reproducibility checksum is never described as a signature, trusted timestamp, independent anchor, settlement proof, or proof of authorship.

## Public artifacts

The GitHub Pages deployment contains only reviewed static assets:

- `index.html` and local presentation assets;
- `demo-sequence.json`;
- `health` as the static capability response;
- `llms.txt`;
- `.well-known/matchflight-agent.json`;
- synthetic fixture and derived receipt links where repository-relative access is safe.

The deployment contains no:

- TxLINE credentials or licensed raw payloads;
- live write routes;
- private environment files;
- wallet, signing, order, wager, trade, deposit, settlement, or payout code;
- claim of an official source result;
- claim of live or devnet verification unless a separate recorded run proves it.

## Public repository and deployment

The intended public repository is `TerminallyLazy/matchflight`, with GitHub Pages at `https://terminallylazy.github.io/matchflight/`.

Before publication, the repository must be scrubbed for secrets, generated private artifacts, local paths, and licensed material. The public history begins from a reviewed state; unrelated local history is not required for the public artifact.

The Pages workflow stages only the static public directory. A workflow file is not evidence of deployment: the final URL and every nested-path asset must be verified from a clean client after publication.

This design does not authorize a Superteam submission, TxLINE subscription activation, wallet connection, credential creation, or publication of licensed data.

## 52-second recording

The recording is captured from the exact verified public deployment and lasts exactly 52 seconds. The six captioned beats last 5, 10, 10, 12, 8, and 7 seconds, totaling exactly 52 seconds.

Storyboard:

1. **0-5 seconds, `#hero-title`:** Agent-native identity and shell command.
2. **5-15 seconds, `#next-control`:** Advance to the inferred scene and its visible evidence edges.
3. **15-25 seconds, `#next-control`:** Advance to the source correction and supersession evidence.
4. **25-37 seconds, `#next-control`:** Advance to the direct/transitive retraction wave and reason codes.
5. **37-45 seconds, `#receipt-details`:** Open the raw receipt, reason codes, and reproducibility checksum.
6. **45-52 seconds, `.authority-strip`:** Close on the non-financial boundary and second invariant.

On-screen captions make narration optional. The recording must remain comprehensible without audio and must not rely on edits that differ from the live public state.

## Outreach package

The outreach artifact centers one primary public demo link, one architectural invariant, and no deck. The technical version may additionally link the raw machine contract required for independent inspection.

Primary question:

> When an autonomous agent's persistent state survives a model or runtime change, what guarantees that its conclusions still match corrected source evidence?

MatchFlight supplies the concrete demonstration. Payment Boundary appears only after the central idea lands, showing that the outside-the-model pattern also constrains agent authority before financial action.

The outreach package includes:

- one concise public-reply version;
- one 100-word direct-message or email version;
- one technical version for agent-infrastructure and crypto partners;
- the verified demo URL;
- the raw artifact and reproduction command.

The message does not lead with crypto recovery, donations, paid reviews, MCP registration, AI fear, or a funding request. No outreach is sent until the public artifact and recording pass all release gates and the exact message is reviewed.

## Verification and acceptance gates

Publication is blocked until fresh evidence confirms all of the following.

### Deterministic behavior

- The complete unit suite passes.
- TypeScript checking passes.
- The production build passes.
- Two clean generations from the same fixture are byte-identical.
- The checked-in public contract matches a fresh generation.
- The report verification command succeeds on the generated artifact.

### Browser behavior

- The four-state journey completes on a desktop viewport.
- A narrow mobile viewport preserves the full causal story without horizontal data loss.
- Keyboard controls expose pause, previous, next, and replay.
- Reduced-motion mode communicates every state without spatial animation.
- Invalid and checksum-mismatched contracts visibly fail closed.
- All static assets return successful responses at the GitHub Pages nested base path.

### Accessibility and presentation

- State changes are announced without flooding assistive technology.
- Focus order and visible focus remain logical.
- Text contrast meets WCAG AA.
- Color is never the only signal for correction or retraction.
- The opening thesis is understandable without scrolling.

### Network and data safety

- The static public journey performs no unexpected external requests.
- The deployed asset set contains no secrets, credentials, private artifacts, licensed raw data, or local absolute paths.
- The static artifact contains no live POST route or financial-action capability.

### Claim integrity

- All demo evidence is labeled synthetic.
- `PROVISIONAL_YES` is never presented as an official outcome.
- `WITHDRAWN_AFTER_CORRECTION` is a MatchFlight evidence state, not a market settlement.
- Checksums and fingerprints are described as reproducibility aids only.
- The no-wagering, no-signing, no-wallet, no-settlement, no-custody, and no-financial-authority boundaries remain visible.

## Planned implementation boundary

Implementation should concentrate on the existing static-demo path:

- extend the generated public contract only where the approved experience needs stable machine fields;
- add or normalize a truthful repository-local CLI entrypoint;
- rebuild `public/index.html`, `public/styles.css`, and `public/app.js` around the validated contract;
- add static agent-discovery artifacts;
- extend tests for deterministic generation, invalid contracts, nested-path assets, keyboard behavior, reduced motion, responsive layout, and safety copy;
- update README and demo documentation after behavior is verified;
- add public repository and Pages configuration only after the scrubbed artifact passes locally.

The core engine should not be refactored unless a failing acceptance test proves a narrow change is necessary.

## Non-goals

- Official prediction-market resolution
- Oracle or proof verification
- Trading, wagering, order placement, or settlement
- Wallet connection, signing, or custody
- TxLINE subscription activation
- Redistribution of licensed provider data
- A hosted write API
- An MCP-first product identity
- A broad Sentinel product-suite redesign
- A Superteam submission
- Automatic outreach before review

## Principal risks and mitigations

### Spectacle outruns evidence

The visual layer could imply more certainty than the engine provides. Every screen therefore derives from the generated contract and keeps synthetic, provisional, and non-authoritative labels visible.

### Agent-first becomes decorative copy

The product could claim to be agent-native while requiring a browser. The shell command, stable JSON, file artifacts, reason codes, and model independence are therefore release requirements.

### Product sprawl dilutes MatchFlight

Payment Boundary could crowd the primary story. It remains below the hero as a short second invariant and does not execute inside the MatchFlight demo.

### Public deployment creates data-rights risk

Only synthetic fixtures and derived public artifacts are deployed. Kalshi access remains disabled, and no live TxLINE material is published without separate written authority.

### A polished demo is mistaken for adoption

The release will describe itself as a public technical proof. Directory presence, views, or downloads are not represented as customers, revenue, integrations, or market validation.

## Definition of done

The work is complete only when:

1. the approved static experience is implemented from the deterministic engine output;
2. every verification gate above passes with fresh evidence;
3. the scrubbed public repository resolves without authentication;
4. the GitHub Pages URL and nested assets resolve from a clean client;
5. the exact 52-second recording is generated from the verified public build;
6. the outreach package references only verified public artifacts;
7. no public outreach is sent before exact-copy review.
