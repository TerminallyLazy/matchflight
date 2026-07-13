import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const publicRoot = join(repositoryRoot, "public");

const expectedManifest = {
  schemaVersion: "matchflight-agent/v1",
  name: "Sentinel MatchFlight",
  description:
    "Deterministic evidence-lineage flight recorder for autonomous decisions",
  homepage: "https://terminallylazy.github.io/matchflight/",
  repository: "https://github.com/TerminallyLazy/matchflight",
  interfaces: {
    shell: {
      runtime: "node>=22",
      command:
        "npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json",
      inputMediaType: "application/x-ndjson",
      outputMediaType: "application/json",
      outputFormatVersion: "matchflight-report/v1",
    },
    staticReplay: {
      contract: "https://terminallylazy.github.io/matchflight/demo-sequence.json",
      formatVersion: "matchflight-static-demo/v2",
    },
  },
  authority: {
    scope: "data_use_only",
    financialAuthority: false,
    canTrade: false,
    canSign: false,
    canSettle: false,
    canVerifySettlement: false,
  },
  claims: {
    syntheticDemo: true,
    officialResult: false,
    liveTxlineVerified: false,
    checksumAuthenticatesSource: false,
  },
  serviceRequest: {
    serviceId: "48-hour-agent-payment-failure-reproduction-sprint",
    catalog: "https://terminallylazy.github.io/sentinel-recovery-support/services.json",
    contract: "https://terminallylazy.github.io/sentinel-recovery-support/service-request.json",
    requestOnly: true,
    asynchronous: true,
    meetingRequired: false,
    movesFunds: false,
    authorizesPayment: false,
    completeHumanApprovedSowRequiredBeforePayment: true,
  },
} as const;

const expectedLlms = `# Sentinel MatchFlight

> A deterministic, shell-first evidence-lineage flight recorder for autonomous decisions.

## Run locally

npm ci
npm run build
npm run matchflight -- replay --input fixtures/correction-goal.ndjson --output artifacts/correction-report.json
npm run matchflight -- verify --report artifacts/correction-report.json

## Public machine artifacts

- Agent contract: ./.well-known/matchflight-agent.json
- Static replay: ./demo-sequence.json
- Synthetic fixture: ./fixtures/correction-goal.ndjson
- Derived report: ./artifacts/correction-report.json
- Correction receipt: ./artifacts/correction-receipt.json

## Optional asynchronous service handoff

- Service ID: 48-hour-agent-payment-failure-reproduction-sprint
- Catalog: https://terminallylazy.github.io/sentinel-recovery-support/services.json
- Request contract: https://terminallylazy.github.io/sentinel-recovery-support/service-request.json

A request moves no funds and authorizes no payment. The fixed-scope sprint is asynchronous, requires no meeting, and requires a separately human-approved SOW and invoice before work or payment.

## Boundary

The public demo is synthetic and data-use-only. MatchFlight does not wager, trade, sign, settle, hold custody, verify settlement, authenticate a source, or assert an official result. Its SHA-256 values are unkeyed reproducibility checks, not signatures.
`;

const expectedHealth = {
  status: "ok",
  mode: "static-replay",
  scope: "data_use_only",
  financialAuthority: false,
  staticDemo: "./demo-sequence.json",
  agentManifest: "./.well-known/matchflight-agent.json",
  llms: "./llms.txt",
} as const;

const expectedFontFiles = [
  [
    "node_modules/@fontsource/b612/files/b612-latin-400-normal.woff2",
    "public/fonts/B612-Regular.woff2",
  ],
  [
    "node_modules/@fontsource/b612/files/b612-latin-700-normal.woff2",
    "public/fonts/B612-Bold.woff2",
  ],
  [
    "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
    "public/fonts/IBMPlexMono-Regular.woff2",
  ],
  ["node_modules/@fontsource/b612/LICENSE", "public/fonts/LICENSE-B612.txt"],
  [
    "node_modules/@fontsource/ibm-plex-mono/LICENSE",
    "public/fonts/LICENSE-IBM-Plex-Mono.txt",
  ],
] as const;

const temporaryPaths: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryPaths.splice(0).map((path) => rm(path, { force: true, recursive: true })),
  );
});

async function expectPublicArtifact(relativePath: string): Promise<void> {
  const artifactPath = join(publicRoot, relativePath);
  expect(relative(publicRoot, artifactPath)).not.toMatch(/^\.\.(?:\/|$)/);
  expect((await lstat(artifactPath)).isFile()).toBe(true);
}

describe("agent discovery contracts", () => {
  it("publishes the exact strict machine manifest", async () => {
    const manifestText = await readFile(
      join(publicRoot, ".well-known/matchflight-agent.json"),
      "utf8",
    );

    expect(JSON.parse(manifestText)).toEqual(expectedManifest);
  });

  it("maps each manifest URL to a repository artifact", async () => {
    const urlArtifacts = new Map([
      [expectedManifest.homepage, "public/index.html"],
      [expectedManifest.repository, "README.md"],
      [
        expectedManifest.interfaces.staticReplay.contract,
        "public/demo-sequence.json",
      ],
    ]);

    for (const value of urlArtifacts.keys()) {
      expect(() => new URL(value)).not.toThrow();
    }
    for (const artifact of urlArtifacts.values()) {
      expect((await lstat(join(repositoryRoot, artifact))).isFile()).toBe(true);
    }
  });

  it("publishes the exact agent-readable commands, artifacts, and boundary", async () => {
    const llmsText = await readFile(join(publicRoot, "llms.txt"), "utf8");
    expect(llmsText).toBe(expectedLlms);
    expect(llmsText).toContain("fixtures/correction-goal.ndjson");
    expect(llmsText).toContain("artifacts/correction-report.json");

    const artifactLinks = [...llmsText.matchAll(/^- [^:]+: \.\/(.+)$/gm)].map(
      (match) => match[1],
    );
    expect(artifactLinks).toEqual([
      ".well-known/matchflight-agent.json",
      "demo-sequence.json",
      "fixtures/correction-goal.ndjson",
      "artifacts/correction-report.json",
      "artifacts/correction-receipt.json",
    ]);
    await Promise.all(artifactLinks.map(expectPublicArtifact));
  });

  it("keeps discovery documents free of secrets and machine-local paths", async () => {
    const discoveryText = (
      await Promise.all([
        readFile(join(publicRoot, "llms.txt"), "utf8"),
        readFile(join(publicRoot, ".well-known/matchflight-agent.json"), "utf8"),
      ])
    ).join("\n");

    expect(discoveryText).not.toMatch(
      /(?:YOUR[_-]|CHANGE[_-]?ME|REPLACE[_-]?ME|<[^>]*(?:key|password|secret|token)[^>]*>)/i,
    );
    expect(discoveryText).not.toMatch(/(?:\/Users\/|\/home\/|[A-Za-z]:\\)/);
  });

  it("publishes a compact health contract linked to discovery", async () => {
    const healthText = await readFile(join(publicRoot, "health"), "utf8");
    expect(healthText).toBe(`${JSON.stringify(expectedHealth)}\n`);

    await Promise.all([
      expectPublicArtifact(expectedHealth.staticDemo.slice(2)),
      expectPublicArtifact(expectedHealth.agentManifest.slice(2)),
      expectPublicArtifact(expectedHealth.llms.slice(2)),
    ]);
  });
});

describe("local public fonts", () => {
  it("copies the exact pinned font assets and licenses byte-for-byte", async () => {
    for (const [source, destination] of expectedFontFiles) {
      const [sourceBytes, destinationBytes] = await Promise.all([
        readFile(join(repositoryRoot, source)),
        readFile(join(repositoryRoot, destination)),
      ]);
      expect(destinationBytes).toEqual(sourceBytes);
    }
  });

  it("publishes valid WOFF2 files", async () => {
    const fontPaths = expectedFontFiles
      .map(([, destination]) => destination)
      .filter((destination) => destination.endsWith(".woff2"));

    for (const fontPath of fontPaths) {
      const bytes = await readFile(join(repositoryRoot, fontPath));
      expect(bytes.subarray(0, 4).toString("ascii")).toBe("wOF2");
    }
  });

  it("rejects missing sources and atomically replaces destinations", async () => {
    const { copyPublicFonts, files } = await import(
      "../scripts/copy-public-fonts.mjs"
    );
    expect(files).toEqual(expectedFontFiles);

    const missingRoot = await mkdtemp(join(tmpdir(), "matchflight-fonts-missing-"));
    temporaryPaths.push(missingRoot);
    for (const [source] of expectedFontFiles.slice(0, -1)) {
      const sourcePath = join(missingRoot, source);
      await mkdir(dirname(sourcePath), { recursive: true });
      await writeFile(sourcePath, source);
    }
    await expect(copyPublicFonts(missingRoot)).rejects.toThrow();

    const copyRoot = await mkdtemp(join(tmpdir(), "matchflight-fonts-copy-"));
    temporaryPaths.push(copyRoot);
    for (const [source] of expectedFontFiles) {
      const sourcePath = join(copyRoot, source);
      await mkdir(dirname(sourcePath), { recursive: true });
      await writeFile(sourcePath, source);
    }

    const firstDestination = join(copyRoot, expectedFontFiles[0][1]);
    const symlinkTarget = join(copyRoot, "must-not-be-overwritten.woff2");
    await mkdir(dirname(firstDestination), { recursive: true });
    await writeFile(symlinkTarget, "unchanged");
    await symlink(symlinkTarget, firstDestination);

    await copyPublicFonts(copyRoot);

    expect(await readFile(symlinkTarget, "utf8")).toBe("unchanged");
    expect((await lstat(firstDestination)).isSymbolicLink()).toBe(false);
    for (const [source, destination] of expectedFontFiles) {
      expect(await readFile(join(copyRoot, destination), "utf8")).toBe(source);
    }
    expect((await readdir(join(copyRoot, "public/fonts"))).sort()).toEqual(
      expectedFontFiles.map(([, destination]) => destination.split("/").at(-1)).sort(),
    );
  });
});
