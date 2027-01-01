import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { verifyPublicSurface } from "../scripts/verify-public-surface.mjs";

const execFileAsync = promisify(execFile);
const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const publicRoot = join(repositoryRoot, "public");
const verifierPath = join(repositoryRoot, "scripts/verify-public-surface.mjs");
const hashManifestPath = join(
  repositoryRoot,
  "scripts/public-surface-hashes.json",
);

const expectedAllowlist = [
  ".nojekyll",
  ".well-known/matchflight-agent.json",
  "app.js",
  "artifacts/correction-receipt.json",
  "artifacts/correction-report.json",
  "assets/landing/hero.webm",
  "assets/landing/hero.webp",
  "assets/landing/matchflight.svg",
  "assets/landing/relays.webp",
  "contract.js",
  "demo-sequence.json",
  "demo-sequence.json.sha256",
  "fixtures/correction-goal.ndjson",
  "fonts/B612-Bold.woff2",
  "fonts/B612-Regular.woff2",
  "fonts/IBMPlexMono-Regular.woff2",
  "fonts/LICENSE-B612.txt",
  "fonts/LICENSE-IBM-Plex-Mono.txt",
  "health",
  "index.html",
  "llms.txt",
  "styles.css",
] as const;

const reviewedFavicon = "data:image/svg+xml," + (await readFile(join(repositoryRoot, "brand/v2/favicon.svg"), "utf8"))
    .trim().replaceAll('"', "'").replace(/\s+/g, " ")
    .replaceAll("<", "%3C").replaceAll(">", "%3E").replaceAll("#", "%23");
const validIndex = [
  `<link rel="icon" href="${reviewedFavicon}" />`,
  '<link rel="stylesheet" href="./styles.css" />',
  '<script src="./app.js" type="module"></script>',
  '<img src="./assets/landing/matchflight.svg" />',
  '<img src="./assets/landing/hero.webp" />',
  '<img src="./assets/landing/relays.webp" />',
  '<video src="./assets/landing/hero.webm"></video>',
  "",
].join("\n");
const validStyles = [
  '@font-face { src: url("./fonts/B612-Regular.woff2") format("woff2"); }',
  '@font-face { src: url("./fonts/B612-Bold.woff2") format("woff2"); }',
  '@font-face { src: url("./fonts/IBMPlexMono-Regular.woff2") format("woff2"); }',
  "",
].join("\n");

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { force: true, recursive: true })),
  );
});

async function createValidPublicTree(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "matchflight-public-surface-"));
  temporaryRoots.push(root);

  for (const relativePath of expectedAllowlist) {
    const absolutePath = join(root, relativePath);
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, await readFile(join(publicRoot, relativePath)));
  }

  return root;
}

async function rejectionMessage(root: string): Promise<string> {
  let rejection: unknown;
  try {
    await verifyPublicSurface(root);
  } catch (error) {
    rejection = error;
  }

  expect(rejection).toBeInstanceOf(Error);
  return (rejection as Error).message;
}

describe.sequential("verifyPublicSurface", () => {
  it("accepts the exact reviewed bytes under the exact recursive allowlist", async () => {
    const root = await createValidPublicTree();

    await expect(verifyPublicSurface(root)).resolves.toEqual(expectedAllowlist);
  });

  it("keeps the landing page and EvidenceOps on the same reviewed brand artwork", async () => {
    const wordmark = await readFile(join(repositoryRoot, "brand/v2/matchflight-on-dark.svg"));
    expect(await readFile(join(publicRoot, "assets/landing/matchflight.svg"))).toEqual(wordmark);
    for (const [dir, prefix] of [["public", "."], ["web/evidenceops", ".."]]) {
      const html = await readFile(join(repositoryRoot, dir, "index.html"), "utf8");
      expect(html).toContain(`rel="icon" href="${reviewedFavicon}"`);
      expect(html).toContain(`src="${prefix}/assets/landing/matchflight.svg"`);
    }
  });

  it("maps every allowlisted path to the current reviewed SHA-256", async () => {
    let manifestText: string | undefined;
    try {
      manifestText = await readFile(hashManifestPath, "utf8");
    } catch {
      // The RED phase intentionally reaches this assertion before the manifest exists.
    }
    expect(manifestText).toBeDefined();
    if (manifestText === undefined) return;

    const manifest = JSON.parse(manifestText) as Record<string, string>;
    expect(Object.keys(manifest).sort()).toEqual(expectedAllowlist);
    for (const relativePath of expectedAllowlist) {
      const bytes = await readFile(join(publicRoot, relativePath));
      expect(manifest[relativePath]).toBe(
        createHash("sha256").update(bytes).digest("hex"),
      );
    }
  });

  it("rejects an otherwise-unrecognized byte mutation at the hash boundary", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "llms.txt"),
      `${await readFile(join(root, "llms.txt"), "utf8")}Harmless wording change.\n`,
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(/reviewed byte hash/i);
  });

  it("rejects a missing allowlisted file", async () => {
    const root = await createValidPublicTree();
    await unlink(join(root, "llms.txt"));

    await expect(verifyPublicSurface(root)).rejects.toThrow(/allowlist/i);
  });

  it("rejects an extra file", async () => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "unreviewed.txt"), "extra\n");

    await expect(verifyPublicSurface(root)).rejects.toThrow(/allowlist/i);
  });

  it("rejects a symlink", async () => {
    const root = await createValidPublicTree();
    await symlink(join(root, "index.html"), join(root, "unreviewed-link"));

    await expect(verifyPublicSurface(root)).rejects.toThrow(/symlink/i);
  });

  it("rejects a non-file filesystem entry", async () => {
    const root = await createValidPublicTree();
    const socketPath = join(root, "unreviewed.sock");
    const server = createServer();
    server.listen(socketPath);
    await once(server, "listening");

    try {
      await expect(verifyPublicSurface(root)).rejects.toThrow(/non-file/i);
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it.each([
    "/Users/alice/private-checkout",
    "/Volumes/Build/private-checkout",
    "/private/var/folders/build/private-checkout",
    "/home/alice/private-checkout",
    "/root/private-checkout",
    "/tmp/private-checkout",
    "/var/lib/private-checkout",
    "/etc/private-checkout",
    "/opt/private-checkout",
    "/usr/local/private-checkout",
    "/srv/private-checkout",
    "/mnt/private-checkout",
    "C:\\Users\\alice\\private-checkout",
    "\\\\server\\share\\private-checkout",
    "file:///opt/private-checkout",
  ])("rejects a machine-local absolute path without echoing it: %s", async (path) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), `build path: ${path}\n`);

    const message = await rejectionMessage(root);
    expect(message).toMatch(/machine-local path/i);
    expect(message).not.toContain(path);
  });

  it.each([
    "/etc/passwd",
    "C:\\Users\\alice\\private.txt",
    "\\\\server\\share\\private.txt",
  ])("rejects a machine-local path after a markup boundary: %s", async (path) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), `${validIndex}<code>${path}</code>\n`);

    const message = await rejectionMessage(root);
    expect(message).toMatch(/machine-local path/i);
    expect(message).not.toContain(path);
  });

  it("rejects a Unicode-leading POSIX path after a markup boundary", async () => {
    const root = await createValidPublicTree();
    const path = "/用户/private-checkout";
    await writeFile(join(root, "index.html"), `${validIndex}<code>${path}</code>\n`);

    const message = await rejectionMessage(root);
    expect(message).toMatch(/machine-local path/i);
    expect(message).not.toContain(path);
  });

  it.each([
    "TXLINE_GUEST_JWT",
    "TXLINE_API_TOKEN",
    "MATCHFLIGHT_WRITE_TOKEN",
  ])("rejects the %s credential name without printing its value", async (name) => {
    const root = await createValidPublicTree();
    const secret = "fixture-secret-value-must-stay-redacted";
    await writeFile(join(root, "index.html"), `${name}=${secret}\n`);

    const message = await rejectionMessage(root);
    expect(message).toMatch(/credential material/i);
    expect(message).not.toContain(secret);
  });

  it("rejects an active credential value even when its name is absent", async () => {
    const root = await createValidPublicTree();
    const secret = "tiny7";
    const previous = process.env.TXLINE_API_TOKEN;
    process.env.TXLINE_API_TOKEN = secret;
    await writeFile(join(root, "index.html"), `embedded=${secret}\n`);

    try {
      const message = await rejectionMessage(root);
      expect(message).toMatch(/credential material/i);
      expect(message).not.toContain(secret);
    } finally {
      if (previous === undefined) {
        delete process.env.TXLINE_API_TOKEN;
      } else {
        process.env.TXLINE_API_TOKEN = previous;
      }
    }
  });

  it("rejects a non-self automatic fetch target", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "app.js"),
      'fetch("https://provider.example/live-market");\n',
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(/fetch target/i);
  });

  it.each([
    'fetch /* reviewed gap */ ("https://provider.example/live-market");',
    "fetch(runtimeTarget);",
  ])("rejects an obfuscated or unverifiable fetch call: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/fetch target/i);
  });

  it.each([
    'fetch.call(null, "./health");',
    'fetch.apply(null, ["./health"]);',
    'fetch.bind(null, "./health");',
    'const request = fetch; request("./health");',
    'fetch?.("./health");',
    'globalThis["fetch"]("./health");',
    'globalThis.fetch("./health");',
  ])("rejects an indirect fetch reference: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/fetch reference/i);
  });

  it.each([
    'const key = "fetch"; globalThis[key]("./health");',
    'const key = "fetch"; window[key]("./health");',
    'const key = "fetch"; self[key]("./health");',
    'const key = "fetch"; globalThis?.[key]?.("./health");',
  ])("rejects a dynamic global computed callable: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /global computed|fetch reference/i,
    );
  });

  it.each([
    'const key = "fetch"; globalThis[key].call(null, "https://provider.example/live-market");',
    'const key = "fetch"; window[key].bind(null);',
    'const key = "fetch"; self[key];',
    'const key = "fetch"; globalThis?.[key]?.call(null, "./health");',
  ])("rejects any dynamic global computed member access: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /global computed|fetch reference/i,
    );
  });

  it.each([
    "const request = new XMLHttpRequest();",
    'const socket = new WebSocket("wss://provider.example/live");',
    'const events = new EventSource("./events");',
    'navigator.sendBeacon("./telemetry", "recorded");',
    'globalThis["Web" + "Socket"]("wss://provider.example/live");',
    'navigator["send" + "Beacon"]("./telemetry", "recorded");',
    'import("./unreviewed-module.js");',
    'const worker = new Worker("./worker.js");',
    'const worker = new SharedWorker("./worker.js");',
  ])("rejects a browser network capability outside reviewed fetches: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /browser network capability/i,
    );
  });

  it.each([
    'element.src = "./pixel.png";',
    'element["href"] = "https://provider.example/";',
    'element.srcset = "./small.png 1x";',
    'form.action = "./submit";',
    'button.formAction = "./submit";',
    'video.poster = "./poster.png";',
    'object.data = "./payload";',
    'element[resourceAttribute] = runtimeTarget;',
    'Object.assign(element, { src: "./pixel.png" });',
    'Reflect.set(element, "href", "./target");',
    'Object.defineProperty(element, "src", { value: "./pixel.png" });',
  ])("rejects a dynamic DOM resource property sink: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/DOM resource sink/i);
  });

  it.each([
    'element.setAttribute("src", "./pixel.png");',
    'element.setAttribute("href", "https://provider.example/");',
    'element.setAttribute("srcset", "./small.png 1x");',
    'element.setAttribute("action", "./submit");',
    'element.setAttribute("formAction", "./submit");',
    'element.setAttribute("poster", "./poster.png");',
    'element.setAttributeNS(null, "data", "./payload");',
  ])("rejects a dynamic DOM resource attribute sink: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/DOM resource sink/i);
  });

  it.each([
    'document.createElement("script");',
    'document.createElement("img");',
    'document.createElement("iframe");',
    'document.createElement("link");',
    'document.createElement("source");',
    'document.createElement("object");',
    'document.createElement("form");',
    'document["create" + "Element"]("script");',
    "document.createElement(runtimeTag);",
  ])("rejects dynamic creation of a resource-loading element: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /resource-loading element/i,
    );
  });

  it("allows inert DOM rendering and static anchor markup before byte integrity rejects rewrites", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "app.js"),
      [
        'const item = document.createElement("li");',
        'item.setAttribute("aria-current", "step");',
        "item.textContent = fixture.href;",
      ].join("\n"),
    );
    await writeFile(
      join(root, "index.html"),
      `${validIndex}<a href="https://docs.example/guide">Documentation</a>\n`,
    );

    const message = await rejectionMessage(root);
    expect(message).toMatch(/reviewed byte hash/i);
    expect(message).not.toMatch(
      /browser network capability|DOM resource sink|resource-loading element/i,
    );
  });

  it("allows reviewed HTTP URLs semantically before byte integrity rejects rewrites", async () => {
    const root = await createValidPublicTree();
    const reviewedUrl = "https://docs.example/home/guide";
    await writeFile(
      join(root, "index.html"),
      `${validIndex}<a href="${reviewedUrl}">Docs</a>\n`,
    );
    await writeFile(
      join(root, "fonts/LICENSE-B612.txt"),
      `License reference: ${reviewedUrl}\n`,
    );

    const message = await rejectionMessage(root);
    expect(message).toMatch(/reviewed byte hash/i);
    expect(message).not.toMatch(/machine-local path/i);
  });

  it("allows reviewed root routes semantically before byte integrity rejects rewrites", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "contract.js"),
      [
        'const stream = "/api/scores/stream";',
        'const historical = "/api/scores/historical/{fixtureId}";',
        'const validation = "/api/scores/stat-validation";',
      ].join("\n"),
    );

    const message = await rejectionMessage(root);
    expect(message).toMatch(/reviewed byte hash/i);
    expect(message).not.toMatch(/machine-local path/i);
  });

  it("rejects an external HTML automatic resource target", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "index.html"),
      '<script src="https://provider.example/runtime.js"></script>\n',
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /automatic resource target/i,
    );
  });

  it("rejects base URL rewriting even when the script target is relative", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "index.html"),
      `<base href="https://provider.example/" />\n${validIndex}`,
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(/base element/i);
  });

  it.each([
    `${validIndex}<body onload='fetch("./health")'></body>\n`,
    `${validIndex}<body onload='f&#x65;tch("./health")'></body>\n`,
    `${validIndex}<iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>\n`,
    `${validIndex}<div style="background:url(&quot;https://provider.example/pixel.png&quot;)"></div>\n`,
    `${validIndex}<style>@import url("https://provider.example/runtime.css");</style>\n`,
    `${validIndex}<meta http-equiv="refresh" content="0;url=https://provider.example/" />\n`,
    `${validIndex}<meta http-equiv="r&#x65;fresh" content="0;url=https://provider.example/" />\n`,
  ])("rejects an executable or unverifiable HTML context", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), source);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /executable|unverifiable|meta refresh/i,
    );
  });

  it.each([
    `${validIndex}<body title=">" onload='fetch("./health")'></body>\n`,
    `${validIndex}<iframe title='>' srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;"></iframe>\n`,
    `${validIndex}<div title=">" style="background:red"></div>\n`,
    `${validIndex}<body\n  title=">"\n  onload='fetch("./health")'\n></body>\n`,
  ])("rejects a forbidden attribute after a quoted greater-than sign", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), source);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /executable|unverifiable/i,
    );
  });

  it.each([
    "&#104;ttps://provider.example/runtime.js",
    "&#x68;ttps://provider.example/runtime.js",
    "https&colon;//provider.example/runtime.js",
  ])("decodes and rejects an entity-obfuscated script target: %s", async (target) => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "index.html"),
      validIndex.replace("./app.js", target),
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /automatic resource target/i,
    );
  });

  it("rejects an unreviewed self-relative automatic script", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "index.html"),
      validIndex.replace("./app.js", "./other.js"),
    );

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /automatic resource target/i,
    );
  });

  it.each([
    validIndex.replace(
      '<script src="./app.js" type="module"></script>\n',
      "",
    ),
    validIndex.replace('<link rel="stylesheet" href="./styles.css" />\n', ""),
    validIndex.replace('<img src="./assets/landing/matchflight.svg" />\n', ""),
    validIndex.replace('<img src="./assets/landing/relays.webp" />\n', ""),
    validIndex.replace(`<link rel="icon" href="${reviewedFavicon}" />\n`, ""),
  ])("rejects a missing reviewed automatic load", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), source);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/reviewed automatic loads/i);
  });

  it.each([
    validIndex.replace(reviewedFavicon, "data:image/svg+xml,%3Csvg/%3E"),
    validIndex.replace("./app.js", "data:text/javascript,alert(1)"),
    validIndex.replace("./styles.css", "data:text/css,body%7Bdisplay:none%7D"),
    `${validIndex}<img src="data:image/svg+xml,%3Csvg onload='alert(1)'/%3E" />\n`,
  ])("rejects data URLs outside the exact reviewed favicon", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "index.html"), source);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /automatic resource target/i,
    );
  });

  it.each([
    '@import url("https://provider.example/runtime.css");',
    'body { background-image: url("https://provider.example/pixel.png"); }',
  ])("rejects an external CSS automatic resource target: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "styles.css"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(
      /automatic resource target/i,
    );
  });

  it("rejects every CSS import, including a self-relative literal", async () => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "styles.css"), `${validStyles}@import "./styles.css";\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/CSS import/i);
  });

  it.each([
    'body { background: image-set("https://provider.example/a.png" 1x); }',
    'body { background: -webkit-image-set("./fonts/B612-Regular.woff2" 1x); }',
  ])("rejects CSS image-set automatic targets: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "styles.css"), `${validStyles}${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/image-set/i);
  });

  it.each([
    `${validStyles}body { background: url("data:image/svg+xml,%3Csvg/%3E"); }\n`,
    `${validStyles}body { background: url("./fonts/Other.woff2"); }\n`,
    validStyles.replace(
      '@font-face { src: url("./fonts/B612-Bold.woff2") format("woff2"); }\n',
      "",
    ),
  ])("rejects CSS outside the exact three reviewed font loads", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "styles.css"), source);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/reviewed font loads/i);
  });

  it.each(["POST", "PUT", "PATCH", "DELETE"])(
    "rejects a %s method declaration",
    async (method) => {
      const root = await createValidPublicTree();
      await writeFile(
        join(root, "app.js"),
        `fetch("./health", { method: "${method}" });\n`,
      );

      await expect(verifyPublicSurface(root)).rejects.toThrow(/write HTTP method/i);
    },
  );

  it.each([
    'fetch("./health", { ["method"]: "POST" });',
    'fetch("./health", { method /* reviewed gap */ : "DELETE" });',
    'fetch("./health", { "method": "PUT" });',
    'fetch("./health", { method: configuredMethod });',
  ])("rejects a computed, comment-separated, or dynamic method: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/HTTP method/i);
  });

  it.each([
    'const options = {}; options.method = "POST";',
    'const options = {}; options["method"] = "DELETE";',
    'const options = {}; options.method = configuredMethod;',
    'const options = {}; options["met" + "hod"] = "PATCH";',
    'const options = { ["met" + "hod"]: "POST" };',
    'const options = { [methodKey]: "POST" };',
  ])("rejects an assigned, concatenated, or unverifiable method: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/HTTP method/i);
  });

  it.each([
    'const options = {}; options.method ||= "POST";',
    'const options = {}; options.method &&= "POST";',
    'const options = {}; options.method ??= "POST";',
    'const options = {}; options.method += "POST";',
    'const options = {}; options["method"] |= "POST";',
  ])("rejects a compound method assignment: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/HTTP method/i);
  });

  it.each([
    'fetch("./health", { method: "GET" && "POST" });',
    'const options = {}; options.method = "HEAD" && "DELETE";',
    'fetch("./health", { method: condition ? "GET" : "POST" });',
    'fetch("./health", { method: `${verb}` });',
    'fetch("./health", { method: "GET" + "" });',
  ])("rejects a method value that is not one complete static literal: %s", async (source) => {
    const root = await createValidPublicTree();
    await writeFile(join(root, "app.js"), `${source}\n`);

    await expect(verifyPublicSurface(root)).rejects.toThrow(/HTTP method/i);
  });

  it("allows proven GET and HEAD semantics before byte integrity rejects rewrites", async () => {
    const root = await createValidPublicTree();
    await writeFile(
      join(root, "app.js"),
      [
        'fetch("./health", { method: "GET" });',
        'fetch /* reviewed gap */ ("./demo-sequence.json", { ["method"]: "HEAD" });',
        "const options = {};",
        'options.method = "GET";',
        'options["method"] = "HEAD";',
        'const computed = { ["met" + "hod"]: "GET" };',
      ].join("\n"),
    );

    const message = await rejectionMessage(root);
    expect(message).toMatch(/reviewed byte hash/i);
    expect(message).not.toMatch(/HTTP method|fetch reference/i);
  });
});

describe("verify-public-surface direct invocation", () => {
  it("verifies public and prints the sorted allowlist", async () => {
    const { stderr, stdout } = await execFileAsync(process.execPath, [verifierPath], {
      cwd: repositoryRoot,
    });

    expect(stderr).toBe("");
    expect(stdout).toBe(`${expectedAllowlist.join("\n")}\n`);
  });

  it("accepts a byte-identical copied tree through the explicit-root path", async () => {
    const root = await createValidPublicTree();
    const { stderr, stdout } = await execFileAsync(
      process.execPath,
      [verifierPath, root],
      { cwd: tmpdir() },
    );

    expect(stderr).toBe("");
    expect(stdout).toBe(`${expectedAllowlist.join("\n")}\n`);
  });

  it("verifies an explicit root instead of silently falling back to public", async () => {
    const root = await createValidPublicTree();
    await unlink(join(root, "llms.txt"));
    let failure: unknown;

    try {
      await execFileAsync(process.execPath, [verifierPath, root], {
        cwd: tmpdir(),
      });
    } catch (error) {
      failure = error;
    }

    expect(failure).toMatchObject({
      stderr: expect.stringMatching(/allowlist/i),
      stdout: "",
    });
  });
});

describe("Pages release gate", () => {
  it("runs every pinned verification step in order before recursive staging", async () => {
    const workflow = await readFile(
      join(repositoryRoot, ".github/workflows/pages.yml"),
      "utf8",
    );
    const actions = [...workflow.matchAll(/uses:\s+(\S+)/g)].map((match) => match[1]);
    expect(actions).toEqual([
      "actions/checkout@v4",
      "actions/setup-node@v4",
      "actions/configure-pages@v5",
      "actions/upload-pages-artifact@v5",
      "actions/deploy-pages@v4",
    ]);

    const orderedSteps = [
      "uses: actions/checkout@v4",
      "uses: actions/setup-node@v4",
      "run: npm ci",
      "run: npx playwright install --with-deps chromium",
      "run: npm run copy:public-fonts",
      "run: npm run check",
      "run: npm test",
      "run: npm run build",
      "run: npm run generate:static-demo",
      "run: npm run matchflight -- verify-demo --sequence public/demo-sequence.json",
      "run: npm run verify:public",
      "run: npm run test:browser",
      "run: npm run verify:public",
      "name: Verify committed public bundle is current",
      "name: Stage verified public-only Pages artifact",
      "cp -R public/. _site/",
      "npm run verify:public -- _site",
      "uses: actions/configure-pages@v5",
      "uses: actions/upload-pages-artifact@v5",
    ];
    let cursor = -1;
    const positions = orderedSteps.map((step) => {
      cursor = workflow.indexOf(step, cursor + 1);
      return cursor;
    });
    expect(positions.every((position) => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));

    expect(workflow.match(/run: npm run verify:public$/gm)).toHaveLength(2);
    expect(workflow).toContain("git diff --exit-code -- public package-lock.json");
    expect(workflow).toContain("cp -R public/. _site/");
    expect(workflow).toContain('test -z "$(find _site -type l -print -quit)"');
    expect(workflow).toContain("npm run verify:public -- _site");
    expect(workflow).toMatch(
      /uses: actions\/upload-pages-artifact@v5\n\s+with:\n\s+path: _site\n\s+include-hidden-files: true/,
    );
    expect(workflow).not.toContain("expected=\"");
  });

  it("keeps deployment main-only with least-privilege Pages permissions", async () => {
    const workflow = await readFile(
      join(repositoryRoot, ".github/workflows/pages.yml"),
      "utf8",
    );

    expect(workflow).toContain("permissions:\n  contents: read");
    expect(workflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(workflow).toContain("permissions:\n      pages: write\n      id-token: write");
  });
});
