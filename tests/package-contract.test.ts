import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const pkg = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as {
  private?: boolean;
  bin?: Record<string, string>;
  scripts?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe("package execution contract", () => {
  it("remains unpublished while exposing installed and repository-local CLIs", () => {
    expect(pkg.private).toBe(true);
    expect(pkg.bin).toEqual({ matchflight: "./dist/cli.js" });
    expect(pkg.scripts?.matchflight).toBe("node dist/cli.js");
  });

  it("pins browser and font build inputs", () => {
    expect(pkg.devDependencies).toMatchObject({
      "@playwright/test": "1.61.1",
      "@fontsource/b612": "5.2.7",
      "@fontsource/ibm-plex-mono": "5.2.7",
    });
  });
});
