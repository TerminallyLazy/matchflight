import { createReadStream } from "node:fs";
import { realpath, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HOST = "127.0.0.1";
const PORT = 4175;
const MOUNT = "/matchflight/";
const publicDirectory = await realpath(
  fileURLToPath(new URL("../public/", import.meta.url)),
);

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".ndjson", "application/x-ndjson; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".woff2", "font/woff2"],
  [".svg", "image/svg+xml"],
  [".webm", "video/webm"],
  [".webp", "image/webp"],
  [".sha256", "text/plain; charset=utf-8"],
]);

function send(response, status, body = "") {
  response.writeHead(status, {
    "Cache-Control": "no-store, max-age=0",
    Pragma: "no-cache",
    Expires: "0",
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

function decodePath(requestUrl) {
  const rawPath = (requestUrl ?? "/").split("?", 1)[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return null;
  }
}

function resolvePublicPath(decodedPath) {
  if (decodedPath === "/matchflight") return null;
  if (!decodedPath.startsWith(MOUNT)) return null;

  const requested = decodedPath.slice(MOUNT.length) || "index.html";
  if (
    requested.includes("\0") ||
    requested.includes("\\") ||
    requested.split("/").some((segment) => segment === "..")
  ) {
    return null;
  }

  const candidate = resolve(publicDirectory, requested);
  if (
    candidate !== publicDirectory &&
    !candidate.startsWith(`${publicDirectory}${sep}`)
  ) {
    return null;
  }
  return candidate;
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    send(response, 405, "Method not allowed\n");
    return;
  }

  const decodedPath = decodePath(request.url);
  if (decodedPath === null) {
    send(response, 400, "Malformed request path\n");
    return;
  }

  const candidate = resolvePublicPath(decodedPath);
  if (candidate === null) {
    send(response, decodedPath.startsWith(MOUNT) ? 400 : 404, "Not found\n");
    return;
  }

  try {
    const [fileStats, canonicalPath] = await Promise.all([
      stat(candidate),
      realpath(candidate),
    ]);
    if (
      !fileStats.isFile() ||
      (canonicalPath !== publicDirectory &&
        !canonicalPath.startsWith(`${publicDirectory}${sep}`))
    ) {
      send(response, 404, "Not found\n");
      return;
    }

    const contentType = decodedPath === `${MOUNT}health`
      ? "application/json; charset=utf-8"
      : contentTypes.get(extname(canonicalPath).toLowerCase());
    if (!contentType) {
      send(response, 415, "Unsupported media type\n");
      return;
    }

    response.writeHead(200, {
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
      Expires: "0",
      "Content-Type": contentType,
      "Content-Length": fileStats.size,
      "X-Content-Type-Options": "nosniff",
    });
    if (request.method === "HEAD") {
      response.end();
      return;
    }
    createReadStream(canonicalPath).pipe(response);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      send(response, 404, "Not found\n");
      return;
    }
    send(response, 500, "Server error\n");
  }
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`MatchFlight public test server: http://${HOST}:${PORT}${MOUNT}\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
