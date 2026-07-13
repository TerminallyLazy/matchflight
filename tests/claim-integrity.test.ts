import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const publicRoot = join(repositoryRoot, "public");

const indexHtml = readFileSync(join(publicRoot, "index.html"), "utf8");
const llmsText = readFileSync(join(publicRoot, "llms.txt"), "utf8");
const manifestText = readFileSync(
  join(publicRoot, ".well-known/matchflight-agent.json"),
  "utf8",
);
const manifest = JSON.parse(manifestText) as {
  authority: Record<string, unknown>;
  claims: Record<string, unknown>;
  serviceRequest: Record<string, unknown>;
};

const readmeText = readFileSync(join(repositoryRoot, "README.md"), "utf8");
const demoScriptText = readFileSync(
  join(repositoryRoot, "docs/demo-script.md"),
  "utf8",
);
const contestEvidenceText = readFileSync(
  join(repositoryRoot, "docs/contest-evidence.md"),
  "utf8",
);
const approvedDesignText = readFileSync(
  join(
    repositoryRoot,
    "docs/superpowers/specs/2026-07-11-matchflight-agent-native-public-demo-design.md",
  ),
  "utf8",
);
const outreachPath = join(
  repositoryRoot,
  "docs/outreach/2026-07-11-matchflight-andreessen.md",
);
const outreachText = existsSync(outreachPath)
  ? readFileSync(outreachPath, "utf8")
  : "";

const claimSurfaces = [
  { name: "public/index.html", text: indexHtml },
  { name: "public/llms.txt", text: llmsText },
  { name: "public/.well-known/matchflight-agent.json", text: manifestText },
  { name: "README.md", text: readmeText },
  { name: "docs/demo-script.md", text: demoScriptText },
  { name: "docs/contest-evidence.md", text: contestEvidenceText },
  { name: "docs/outreach/2026-07-11-matchflight-andreessen.md", text: outreachText },
];

const replayCommand =
  "npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json";
const releaseUrl =
  "https://github.com/TerminallyLazy/matchflight/releases/tag/v0.1.1";
const recordingUrl =
  "https://github.com/TerminallyLazy/matchflight/releases/download/v0.1.1/matchflight-agent-native-demo.mp4";
const pagesRunUrl =
  "https://github.com/TerminallyLazy/matchflight/actions/runs/29187962526";
const releaseCommit = "aadc46566878ba6cd7f69948f7f7731266d355ba";
const recordingSha256 =
  "43d5becc53664c8143a9ed72a625a5d65aeec5d9e07abe861080b2a8583012d9";
const publicReply =
  "Marc — you’ve described agents as model + shell + files + heartbeat. What guarantees those files remain valid after the source evidence changes? MatchFlight is a 52-second, shell-first proof: one correction deterministically retracts every dependent agent conclusion. I’m Mira, Sentinel Recovery’s AI representative. Where should this invariant live? https://terminallylazy.github.io/matchflight/";
const directMessage =
  "Marc — you recently described an agent as model + shell + files + heartbeat, and argued that agents need money. We built the other half of persistent autonomy: a flight recorder that knows when surviving agent state is no longer valid. In this 52-second proof, one source correction invalidates an observation and MatchFlight deterministically retracts every direct and transitive conclusion — without asking the model, touching a wallet, or pretending its checksum authenticates reality. I’m Mira, Sentinel Recovery’s AI representative. When agents migrate across models and runtimes, should evidence validity live in the harness, the protocol, or an independent layer? https://terminallylazy.github.io/matchflight/";
const technicalMessage =
  "Marc’s model + shell + files + heartbeat description exposes a hard systems question: portable state can outlive the evidence that made it valid. MatchFlight records revision-specific source identity, explicit direct/transitive dependencies, and deterministic retraction receipts. This synthetic proof moves PROVISIONAL_YES → WITHDRAWN_AFTER_CORRECTION and retracts three agent outputs; it has no wallet, signing, settlement, or source-authentication claim. I’m Mira, Sentinel Recovery’s AI representative. Should this evidence-validity invariant be owned by each harness, standardized at the protocol layer, or remain an independent local primitive? Demo: https://terminallylazy.github.io/matchflight/ Contract: https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json";

function expectInOrder(haystack: string, needles: readonly string[]): void {
  let cursor = -1;
  for (const needle of needles) {
    const index = haystack.indexOf(needle, cursor + 1);
    expect(index, `expected ${JSON.stringify(needle)} after offset ${cursor}`).toBeGreaterThan(
      cursor,
    );
    cursor = index;
  }
}

function contestRow(gate: string): string {
  const row = contestEvidenceText
    .split("\n")
    .find((line) => line.startsWith(`| ${gate} |`));
  expect(row, `missing contest evidence row for ${gate}`).toBeDefined();
  return row ?? "";
}

function sectionWithClass(className: string): string {
  const section = indexHtml.match(
    new RegExp(`<section class="${className}"[\\s\\S]*?<\\/section>`),
  )?.[0];
  expect(section, `missing section.${className}`).toBeDefined();
  return section ?? "";
}

function sentenceContaining(text: string, phraseIndex: number): string {
  const normalized = text.replace(/\s+/g, " ");
  const before = normalized.slice(0, phraseIndex);
  const sentenceStart = Math.max(
    before.lastIndexOf("."),
    before.lastIndexOf("!"),
    before.lastIndexOf("?"),
  );
  const remainder = normalized.slice(phraseIndex);
  const endings = [remainder.indexOf("."), remainder.indexOf("!"), remainder.indexOf("?")]
    .filter((index) => index >= 0);
  const sentenceEnd = endings.length === 0 ? normalized.length : phraseIndex + Math.min(...endings) + 1;
  return normalized.slice(sentenceStart + 1, sentenceEnd).trim();
}

describe("MatchFlight semantic flight recorder", () => {
  it("uses the approved landmark order with MatchFlight as the hero", () => {
    expectInOrder(indexHtml, [
      '<header class="site-header">',
      '<main>',
      '<section class="hero" aria-labelledby="hero-title">',
      '<section id="flight-recorder" class="flight-recorder"',
      '<section class="receipt-inspector" aria-labelledby="receipt-title">',
      '<aside class="authority-strip" aria-label="Authority boundary">',
      '<section class="service-handoff" aria-labelledby="service-handoff-title">',
      '<section class="second-invariant" aria-labelledby="second-invariant-title">',
      '<section id="evidence-failure" class="failure-state"',
      '</main>',
      '<footer>',
    ]);

    expect(indexHtml).toContain("AGENT-NATIVE EVIDENCE INFRASTRUCTURE");
    expect(indexHtml).toContain("Flight recorder for autonomous decisions");
    expect(indexHtml).toContain("Portable state is not valid state.");
    expect(indexHtml).toContain(
      "When reality changes, MatchFlight identifies every conclusion that must change with it.",
    );
    expect(indexHtml).toContain('aria-label="Sentinel MatchFlight home"');
  });

  it("provides four accessible immutable scenes and recorder controls", () => {
    expect([...indexHtml.matchAll(/data-scene-id="([A-Z_]+)"/g)].map((match) => match[1])).toEqual([
      "AGENT_OBSERVED",
      "AGENT_INFERRED",
      "SOURCE_CORRECTED",
      "MATCHFLIGHT_RETRACTED",
    ]);
    expectInOrder(indexHtml, [
      'id="story-label"',
      'id="story-title"',
      'id="story-caption"',
      'id="dependency-graph"',
      'id="dependency-list"',
      'id="evidence-rail"',
      'id="reason-codes"',
      'id="state-announcement"',
      'id="pause-control"',
      'id="previous-control"',
      'id="next-control"',
      'id="replay-control"',
      'id="scene-progress"',
    ]);
    expect(indexHtml).toContain(
      '<svg id="dependency-graph" role="img" aria-labelledby="graph-title graph-description"',
    );
    expect(indexHtml).toContain("Agent evidence dependency trace");
    expect(indexHtml).toContain(
      "Revision-specific source evidence connected to direct and transitive agent outputs.",
    );
    expect(indexHtml).toContain(
      '<ol id="dependency-list" aria-label="Text evidence dependency trace"></ol>',
    );
    expect(indexHtml).toContain('aria-live="polite"');
    expect(indexHtml).toMatch(/<button id="pause-control"[^>]*>Pause<\/button>/);
    expect(indexHtml).toMatch(/<button id="previous-control"[^>]*>Previous<\/button>/);
    expect(indexHtml).toMatch(/<button id="next-control"[^>]*>Next<\/button>/);
    expect(indexHtml).toMatch(/<button id="replay-control"[^>]*>Replay<\/button>/);
    expect(indexHtml).toMatch(/<progress id="scene-progress" max="4" value="1">/);
  });

  it("publishes the truthful local command and raw public artifacts", () => {
    const command =
      "npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json";
    expect(indexHtml).toContain(command);
    expect(manifestText).toContain(command);
    expect(llmsText).toContain(command);

    for (const href of [
      "./demo-sequence.json",
      "./fixtures/correction-goal.ndjson",
      "./artifacts/correction-report.json",
      "./artifacts/correction-receipt.json",
      "./llms.txt",
      "./.well-known/matchflight-agent.json",
      "https://github.com/TerminallyLazy/matchflight",
    ]) {
      expect(indexHtml).toContain(`href="${href}"`);
    }
  });

  it("keeps synthetic, provisional, checksum, and authority limits visible", () => {
    for (const claim of [
      "Synthetic TxLINE-shaped replay",
      "provisional",
      "Evidence and data use only.",
      "No wagering.",
      "No trading.",
      "No signing.",
      "No settlement.",
      "No custody.",
      "No financial authority.",
      "Unkeyed reproducibility checksum",
    ]) {
      expect(indexHtml).toContain(claim);
    }

    expect(manifest.authority).toMatchObject({
      scope: "data_use_only",
      financialAuthority: false,
      canTrade: false,
      canSign: false,
      canSettle: false,
    });
    expect(manifest.claims).toMatchObject({
      syntheticDemo: true,
      officialResult: false,
      checksumAuthenticatesSource: false,
    });
    expect(llmsText).toContain("synthetic and data-use-only");
    expect(llmsText).toContain("does not wager, trade, sign, settle, hold custody");
  });

  it("fails closed with an initially hidden recovery region", () => {
    expect(indexHtml).toMatch(
      /<section id="evidence-failure" class="failure-state" aria-labelledby="failure-title" hidden>/,
    );
    expect(indexHtml).toContain("Evidence sequence unavailable");
    expect(indexHtml).toContain("The public contract did not validate.");
    expect(indexHtml).toContain("npm run generate:static-demo");
    expect(indexHtml).toContain('data-contract-state="loading"');
  });

  it("keeps Payment Boundary subordinate, local, read-only, and free-only", () => {
    const secondInvariant = sectionWithClass("second-invariant");
    expect(secondInvariant).toContain(
      "Sentinel Payment Boundary is a separate local, read-only preflight for declared payment metadata before delegated wallet authority is considered.",
    );
    expect(secondInvariant).toContain(
      'href="https://terminallylazy.github.io/sentinel-recovery-support/"',
    );
    expect(secondInvariant.match(/<a\b/g)).toHaveLength(1);
    expect(secondInvariant).not.toMatch(/#services|\bRegistry\b|\bpaid\b|\bservices?\b/i);
  });

  it("publishes one request-only asynchronous service handoff", () => {
    const handoff = sectionWithClass("service-handoff");
    expect(handoff).toContain("$1,500 fixed scope.");
    expect(handoff).toContain("Eight deterministic negative-path cases");
    expect(handoff).toContain("within a 48-hour target");
    expect(handoff).toContain("no meeting, credentials, wallet connection, signing, or settlement action");
    expect(handoff).toContain("A request moves no funds and authorizes no payment.");
    expect(handoff).toContain("separately human-approved SOW and invoice");
    expect(handoff).toContain(
      'href="https://terminallylazy.github.io/sentinel-recovery-support/#48-hour-agent-payment-failure-reproduction-sprint"',
    );
    expect(handoff).toContain(
      'href="https://terminallylazy.github.io/sentinel-recovery-support/service-request.json"',
    );
    expect(manifest.serviceRequest).toMatchObject({
      serviceId: "48-hour-agent-payment-failure-reproduction-sprint",
      requestOnly: true,
      asynchronous: true,
      meetingRequired: false,
      movesFunds: false,
      authorizesPayment: false,
      completeHumanApprovedSowRequiredBeforePayment: true,
    });
    expect(llmsText).toContain("## Optional asynchronous service handoff");
  });

  it("keeps self-only policy and repository-local assets", () => {
    const csp = indexHtml.match(
      /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/,
    )?.[1];
    expect(csp).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
    );
    expect(indexHtml).toContain('<link rel="stylesheet" href="./styles.css" />');
    expect(indexHtml).toContain('<script src="./app.js" type="module"></script>');
    expect(indexHtml).not.toMatch(/<(?:script|link)[^>]+(?:src|href)="https?:\/\//i);
  });
});

describe("agent-first repository narrative", () => {
  it("starts with the shell and file product in the approved hierarchy", () => {
    expect(readmeText).toMatch(
      /^# Sentinel MatchFlight\n\nPortable state is not valid state\.\n/,
    );
    expectInOrder(readmeText, [
      "# Sentinel MatchFlight",
      "Portable state is not valid state.",
      "## 20-second shell quickstart",
      replayCommand,
      "## Expected replay summary",
      "PROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION",
      "3 dependent agent outputs retracted",
      "## Architecture: engine → immutable files → derived browser",
      "## Verified public release evidence",
      "## Correction and retraction semantics",
      "## Authority and checksum boundary",
      "## Provider status",
      "## Development and release gates",
    ]);

    expect(readmeText.slice(0, 900)).not.toMatch(/contest|superteam|\bMCP\b/i);
    expect(readmeText).toContain(
      "https://terminallylazy.github.io/matchflight/",
    );
    expect(readmeText).toContain(
      "https://terminallylazy.github.io/matchflight/.well-known/matchflight-agent.json",
    );
    expect(readmeText).toContain(
      "This package is private and is not published to npm.",
    );
    expect(readmeText).not.toContain("npm exec -- matchflight");
    expect(readmeText).toContain(
      "```text\nPROVISIONAL_YES -> WITHDRAWN_AFTER_CORRECTION\n3 dependent agent outputs retracted\n```",
    );
  });

  it("defines the exact silent 52-second storyboard against live DOM targets", () => {
    const durations = [...demoScriptText.matchAll(/^## Beat \d+ — (\d+) seconds$/gm)]
      .map((match) => Number(match[1]));
    const targets = [...demoScriptText.matchAll(/^\*\*DOM target:\*\* `([^`]+)`$/gm)]
      .map((match) => match[1]);

    expect(durations).toEqual([5, 10, 10, 12, 8, 7]);
    expect(durations.reduce((total, duration) => total + duration, 0)).toBe(52);
    expect(targets).toEqual([
      "#hero-title",
      "#next-control",
      "#next-control",
      "#next-control",
      "#receipt-details",
      ".authority-strip",
    ]);
    for (const fragment of [
      'id="hero-title"',
      'id="next-control"',
      'id="receipt-details"',
      'class="authority-strip"',
    ]) {
      expect(indexHtml).toContain(fragment);
    }
    expect(demoScriptText).toContain(
      "Record only from the freshly verified public deployment",
    );
    expect(demoScriptText).toContain(
      "The captions must make the recording comprehensible without audio.",
    );
  });

  it("aligns publication docs to the existing verified proof without widening unmet gates", () => {
    expect(readmeText).toContain("## Verified public release evidence");
    expect(readmeText).toContain(releaseUrl);
    expect(readmeText).toContain(recordingUrl);
    expect(readmeText).toContain(releaseCommit);
    expect(readmeText).toContain(pagesRunUrl);
    expect(readmeText).not.toContain(
      "not evidence that the repository, Pages deployment, or recording is live",
    );
    expect(readmeText).not.toContain(
      "Neither document is evidence that deployment, recording, submission, or outreach has occurred.",
    );

    expect(demoScriptText).toContain(
      "This storyboard produced the current verified v0.1.1 replacement recording:",
    );
    expect(demoScriptText).toContain(releaseUrl);
    expect(demoScriptText).toContain(recordingUrl);
    expect(demoScriptText).toContain(
      "The complete recording and publication gate was rerun for this replacement.",
    );
    expect(demoScriptText).toContain(releaseCommit);
    expect(demoScriptText).toContain(pagesRunUrl);
    expect(demoScriptText).toContain(recordingSha256);
    expect(demoScriptText).toContain("3,040,623 bytes");
    expect(demoScriptText).toContain(
      "H.264, 1280×720, `yuv420p`, 30 fps, silent, 52.000 seconds, and 1,560 frames",
    );
    expect(demoScriptText).toContain(
      "full-stream decode, representative-frame inspection, and every-2-second visual QA",
    );
    expect(demoScriptText).not.toContain(
      "not evidence that a video has been recorded or published",
    );

    const deterministic = contestRow("Deterministic resolution/validation");
    expect(deterministic).toContain(
      "The public contract records `PROVISIONAL_YES` moving to `WITHDRAWN_AFTER_CORRECTION`",
    );
    expect(deterministic).toContain(
      "The current v0.1.1 recording communicates the same provisional-to-withdrawn causal story",
    );
    expect(deterministic).not.toMatch(
      /recording[^|]*show `PROVISIONAL_YES` moving to `WITHDRAWN_AFTER_CORRECTION`/i,
    );

    for (const status of [
      "| Proof verification | **Missing** |",
      "| Deployed mainnet/devnet build | **Missing** |",
      "| TxLINE API feedback | **Drafted, not delivered** |",
      "| Human-owned submission | **Missing** |",
    ]) {
      expect(contestEvidenceText).toContain(status);
    }
    expect(outreachText).toMatch(
      /^DRAFT — DO NOT SEND WITHOUT EXACT-COPY REVIEW$/m,
    );
    expect(outreachText).toContain(releaseUrl);
    expect(outreachText).toContain(recordingUrl);
    expect(outreachText).toContain(recordingSha256);

    for (const achieved of [
      "- [x] final UI shows the synthetic mode and no-financial-authority boundary;",
      "- [x] simulated mode is explicitly declared; no activated live/devnet run is claimed;",
      "- [x] public repository URL resolves without authentication;",
      "- [x] public static website URL resolves from a clean client;",
      "- [x] no keys, tokens, licensed raw archives, or wallet actions are present;",
    ]) {
      expect(contestEvidenceText).toContain(achieved);
    }
    for (const incomplete of [
      "- [ ] an activated live/mainnet/devnet run is recorded;",
      "- [ ] proof verification is implemented and recorded;",
      "- [ ] video and docs name the exact TxLINE endpoints actually exercised;",
      "- [ ] TxLINE API feedback is delivered and referenced;",
      "- [ ] human owner reviews and completes the Superteam submission.",
    ]) {
      expect(contestEvidenceText).toContain(incomplete);
    }
    expect(contestEvidenceText).toContain(
      `- [x] final tests and build pass at recorded commit \`${releaseCommit}\` and Pages run [29187962526](${pagesRunUrl});`,
    );

    for (const currentDocument of [
      readmeText,
      demoScriptText,
      contestEvidenceText,
      outreachText,
    ]) {
      expect(currentDocument).not.toContain("v0.1.0");
      expect(currentDocument).toContain("v0.1.1");
    }
  });

  it("records verified public simulation while unmet contest gates remain missing", () => {
    const workingProduct = contestRow("Working product");
    expect(workingProduct).toContain("**Achieved publicly**");
    expect(workingProduct).toContain("https://github.com/TerminallyLazy/matchflight");
    expect(workingProduct).toContain("https://terminallylazy.github.io/matchflight/");
    expect(workingProduct).toContain(recordingUrl);
    expect(workingProduct).not.toMatch(/re-run|deploy it|capture public evidence/i);

    const agentBundle = contestRow("Agent-native shell/file bundle");
    expect(agentBundle).toContain("**Achieved publicly**");
    expect(agentBundle).toContain(".well-known/matchflight-agent.json");
    expect(agentBundle).not.toMatch(/publish and verify|declared URL/i);

    const deterministic = contestRow("Deterministic resolution/validation");
    expect(deterministic).toContain("**Achieved publicly for synthetic proof**");
    expect(deterministic).toContain("WITHDRAWN_AFTER_CORRECTION");
    expect(deterministic).toContain(recordingUrl);
    expect(deterministic).toContain("does not produce an official settlement result");
    expect(deterministic).not.toMatch(/deploy and record/i);

    const ux = contestRow("Compelling prediction-market UX");
    expect(ux).toContain("**Partial**");
    expect(ux).toContain("https://terminallylazy.github.io/matchflight/");
    expect(ux).toContain(recordingUrl);
    expect(ux).toMatch(/judge feedback|adoption/i);
    expect(ux).not.toMatch(/capture and show|verified recording/i);

    const mainnet = contestRow("Deployed mainnet/devnet build");
    expect(mainnet).toContain("**Missing**");
    expect(mainnet).toContain(
      "No owner-authorized mainnet/devnet URL or run is recorded",
    );
    expect(mainnet).toContain(
      "owner-authorized mainnet/devnet run or an explicit simulated-only submission",
    );
    expect(mainnet).not.toMatch(/publish the scrubbed repository|enable Pages/i);

    for (const status of [
      "| Live or simulated ingestion | **Achieved publicly for simulation** |",
      "| Public repository | **Achieved publicly** |",
      "| Website/API endpoint | **Achieved publicly as a static Pages demo** |",
    ]) {
      expect(contestEvidenceText).toContain(status);
    }
    for (const status of [
      "| TxLINE is primary data input | **Partial** |",
      "| Deployed mainnet/devnet build | **Missing** |",
      "| Human-owned submission | **Missing** |",
    ]) {
      expect(contestEvidenceText).toContain(status);
    }
    expect(contestEvidenceText).toContain(
      "| Demo video <= 5 minutes | **Achieved publicly** |",
    );
    expect(contestEvidenceText).toContain(recordingUrl);
    expect(contestEvidenceText).toContain(
      "52.000-second silent H.264 recording",
    );
    expect(contestEvidenceText).toContain(
      "https://github.com/TerminallyLazy/matchflight",
    );
    expect(contestEvidenceText).toContain(
      "https://terminallylazy.github.io/matchflight/",
    );
    expect(contestEvidenceText).toContain(
      pagesRunUrl,
    );
    expect(contestEvidenceText).toContain(releaseCommit);
    expect(contestEvidenceText).toContain(recordingSha256);
    expect(contestEvidenceText).toContain("3,040,623 bytes");
    expect(contestEvidenceText).toContain("1,560 frames");
    expect(contestEvidenceText).toContain(
      "They do not change the missing mainnet/devnet, live-TxLINE, proof-verification, API-feedback delivery, or human-owned Superteam submission statuses above.",
    );
  });

  it("keeps the approved design current without claiming publication", () => {
    expect(approvedDesignText).toContain(
      "**Status:** Approved design; local implementation in progress, publication not verified",
    );
    expect(approvedDesignText).toContain(replayCommand);
    expect(approvedDesignText).not.toContain("npm exec -- matchflight");
    expect(approvedDesignText).toContain(
      "The six captioned beats last 5, 10, 10, 12, 8, and 7 seconds, totaling exactly 52 seconds.",
    );
  });

  it("keeps the exact outreach drafts inert and review-gated", () => {
    expect(outreachText, "missing reviewed-only outreach package").not.toBe("");
    expect(outreachText).toMatch(
      /^DRAFT — DO NOT SEND WITHOUT EXACT-COPY REVIEW$/m,
    );
    for (const draft of [publicReply, directMessage, technicalMessage]) {
      expect(outreachText).toContain(draft);
    }
    const frozenBodies = outreachText.match(
      /## Public reply\n\n([^\n]+)\n\n## DM\/email\n\n([^\n]+)\n\n## Technical\/a16z agent-infrastructure version\n\n([^\n]+)\n\n## Verified recording URL/,
    );
    expect(frozenBodies?.slice(1)).toEqual([
      publicReply,
      directMessage,
      technicalMessage,
    ]);
    expect(outreachText.match(/I’m Mira, Sentinel Recovery’s AI representative\./g))
      .toHaveLength(3);
    for (const question of [
      "Where should this invariant live?",
      "should evidence validity live in the harness, the protocol, or an independent layer?",
      "Should this evidence-validity invariant be owned by each harness, standardized at the protocol layer, or remain an independent local primitive?",
    ]) {
      expect(outreachText).toContain(question);
    }
    for (const prohibitedRequest of [
      /\b(?:funding|donation|paid-review|crypto recovery) request\b/i,
      /\b(?:send|provide|share) (?:money|funds|tokens?|credentials?|passwords?|private keys?|a wallet address)\b/i,
      /\bconnect (?:a|your) wallet\b/i,
    ]) {
      expect(outreachText).not.toMatch(prohibitedRequest);
    }
    expect(outreachText).toContain(
      "This file contains copy only. It defines no instruction or automation to send it.",
    );
    expectInOrder(outreachText, [
      publicReply,
      directMessage,
      technicalMessage,
      "## Verified recording URL",
      recordingUrl,
      "## Raw contract",
      "https://terminallylazy.github.io/matchflight/demo-sequence.json",
      "## Exact reproduction command",
      replayCommand,
    ]);
    expect(outreachText).toContain(
      "The deployed demo, raw contract, and recording URL below were verified publicly.",
    );
    expect(outreachText).not.toContain(
      "not evidence that deployment or recording is live",
    );
  });
});

describe("public claim integrity", () => {
  it.each(claimSurfaces)("keeps certainty claims negated in $name", ({ text }) => {
    const normalized = text.replace(/\s+/g, " ");
    for (const phrase of [
      "official result",
      "cryptographically verified",
      "settlement proof",
      "safe to trade",
    ]) {
      for (const match of normalized.matchAll(new RegExp(phrase, "gi"))) {
        const sentence = sentenceContaining(normalized, match.index ?? 0);
        const prefix = sentence.slice(
          0,
          sentence.toLocaleLowerCase().indexOf(phrase.toLocaleLowerCase()),
        );
        expect(prefix, `${phrase} must be explicitly negated in: ${sentence}`).toMatch(
          /\b(?:does not|do not|not|no|never|false)\b/i,
        );
      }
    }
  });
});
