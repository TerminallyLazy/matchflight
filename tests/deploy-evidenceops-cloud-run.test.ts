import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const deployScript = new URL(
  "../scripts/deploy-evidenceops-cloud-run.sh",
  import.meta.url,
).pathname;

describe("EvidenceOps Cloud Run deployment guard", () => {
  it("requires a bearer secret for public demos and preserves guarded private deploys", () => {
    const temporaryDirectory = mkdtempSync(join(tmpdir(), "matchflight-gcloud-"));
    const gcloudLog = join(temporaryDirectory, "gcloud.log");
    const fakeGcloud = join(temporaryDirectory, "gcloud");
    writeFileSync(
      fakeGcloud,
      '#!/bin/sh\nprintf "%s\\n" "$*" >> "$MATCHFLIGHT_TEST_GCLOUD_LOG"\n',
      { mode: 0o755 },
    );
    const baseEnvironment = {
      ...process.env,
      PATH: temporaryDirectory,
      MATCHFLIGHT_TEST_GCLOUD_LOG: gcloudLog,
      MATCHFLIGHT_GCP_PROJECT: "matchflight-test",
      MATCHFLIGHT_RUNTIME_SERVICE_ACCOUNT:
        "matchflight-runtime@matchflight-test.iam.gserviceaccount.com",
    };

    try {
      const rejected = spawnSync("/bin/bash", [deployScript], {
        encoding: "utf8",
        env: {
          ...baseEnvironment,
          MATCHFLIGHT_PUBLIC_DEMO: "true",
          MATCHFLIGHT_EVIDENCEOPS_SECRET: "",
        },
      });
      expect(rejected.status).toBe(2);
      expect(rejected.stderr).toContain("Public EvidenceOps deployments require");
      expect(existsSync(gcloudLog)).toBe(false);

      const publicDeploy = spawnSync("/bin/bash", [deployScript], {
        encoding: "utf8",
        env: {
          ...baseEnvironment,
          MATCHFLIGHT_PUBLIC_DEMO: "true",
          MATCHFLIGHT_EVIDENCEOPS_SECRET: "evidenceops-demo-token",
        },
      });
      expect(publicDeploy.status).toBe(0);
      expect(readFileSync(gcloudLog, "utf8")).toContain("--allow-unauthenticated");
      expect(readFileSync(gcloudLog, "utf8")).toContain(
        "--set-secrets=MATCHFLIGHT_EVIDENCEOPS_TOKEN=evidenceops-demo-token:latest",
      );

      rmSync(gcloudLog);
      const privateDeploy = spawnSync("/bin/bash", [deployScript], {
        encoding: "utf8",
        env: {
          ...baseEnvironment,
          MATCHFLIGHT_PUBLIC_DEMO: "false",
          MATCHFLIGHT_EVIDENCEOPS_SECRET: "",
        },
      });
      expect(privateDeploy.status).toBe(0);
      const privateCalls = readFileSync(gcloudLog, "utf8");
      expect(privateCalls).toContain("--no-allow-unauthenticated");
      expect(privateCalls).not.toContain("--set-secrets");
    } finally {
      rmSync(temporaryDirectory, { recursive: true, force: true });
    }
  });
});
