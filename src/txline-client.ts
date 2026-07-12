import {
  ScoreEventSchema,
  type IngestEnvelope,
  type ScoreEvent,
} from "./contracts.js";

const ALLOWED_ORIGINS = new Set([
  "https://txline.txodds.com",
  "https://txline-dev.txodds.com",
]);

export interface TxLineClientOptions {
  baseUrl: string;
  guestJwt: string;
  apiToken: string;
  fetchImpl?: typeof fetch;
  maxResponseBytes?: number;
  maxSseFrameBytes?: number;
}

interface SseMessage {
  id?: string;
  event?: string;
  data?: string;
}

function assertFixtureId(fixtureId: number): void {
  if (!Number.isSafeInteger(fixtureId) || fixtureId < 0) {
    throw new TypeError("fixtureId must be a non-negative safe integer");
  }
}

function parseSseBlock(block: string): SseMessage | undefined {
  const message: SseMessage = {};
  const data: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    if (!rawLine || rawLine.startsWith(":")) continue;
    const separator = rawLine.indexOf(":");
    const field = separator === -1 ? rawLine : rawLine.slice(0, separator);
    const value = separator === -1 ? "" : rawLine.slice(separator + 1).replace(/^ /, "");
    if (field === "id") message.id = value;
    if (field === "event") message.event = value;
    if (field === "data") data.push(value);
  }

  if (data.length > 0) message.data = data.join("\n");
  return Object.keys(message).length === 0 ? undefined : message;
}

export function parseSseText(input: string): SseMessage[] {
  return input
    .replace(/\r\n/g, "\n")
    .split("\n\n")
    .map(parseSseBlock)
    .filter((message): message is SseMessage => message !== undefined);
}

export class TxLineClient {
  readonly #baseUrl: URL;
  readonly #guestJwt: string;
  readonly #apiToken: string;
  readonly #fetch: typeof fetch;
  readonly #maxResponseBytes: number;
  readonly #maxSseFrameBytes: number;

  constructor(options: TxLineClientOptions) {
    const baseUrl = new URL(options.baseUrl);
    if (!ALLOWED_ORIGINS.has(baseUrl.origin) || (baseUrl.pathname !== "/" && baseUrl.pathname !== "")) {
      throw new Error("TxLINE base URL must be an allowlisted HTTPS origin with no path");
    }
    if (!options.guestJwt.trim() || !options.apiToken.trim()) {
      throw new Error("TxLINE guest JWT and activated API token are required");
    }

    this.#baseUrl = baseUrl;
    this.#guestJwt = options.guestJwt;
    this.#apiToken = options.apiToken;
    this.#fetch = options.fetchImpl ?? fetch;
    this.#maxResponseBytes = options.maxResponseBytes ?? 4 * 1024 * 1024;
    this.#maxSseFrameBytes = options.maxSseFrameBytes ?? 256 * 1024;
    if (!Number.isSafeInteger(this.#maxResponseBytes) || this.#maxResponseBytes < 1) {
      throw new TypeError("maxResponseBytes must be a positive safe integer");
    }
    if (!Number.isSafeInteger(this.#maxSseFrameBytes) || this.#maxSseFrameBytes < 1) {
      throw new TypeError("maxSseFrameBytes must be a positive safe integer");
    }
  }

  async fetchHistorical(fixtureId: number, signal?: AbortSignal): Promise<IngestEnvelope[]> {
    assertFixtureId(fixtureId);
    const response = await this.#request(`/api/scores/historical/${fixtureId}`, signal);
    const payload = await this.#readJson(response);
    if (!Array.isArray(payload)) throw new Error("TxLINE historical response must be an array");
    return payload.map((event) => ({
      source: "txline-historical" as const,
      event: ScoreEventSchema.parse(event),
    }));
  }

  async fetchStatValidation(
    input: { fixtureId: number; seq: number; statKeys: readonly number[] },
    signal?: AbortSignal,
  ): Promise<unknown> {
    assertFixtureId(input.fixtureId);
    if (!Number.isSafeInteger(input.seq) || input.seq < 0) throw new TypeError("seq must be non-negative");
    if (input.statKeys.length === 0 || input.statKeys.some((key) => !Number.isSafeInteger(key) || key < 0)) {
      throw new TypeError("statKeys must contain non-negative integers");
    }
    const params = new URLSearchParams({
      fixtureId: String(input.fixtureId),
      seq: String(input.seq),
      statKeys: input.statKeys.join(","),
    });
    const response = await this.#request(`/api/scores/stat-validation?${params}`, signal);
    return this.#readJson(response);
  }

  async streamScores(input: {
    fixtureId?: number;
    lastEventId?: string;
    signal?: AbortSignal;
    onEvent: (event: ScoreEvent, metadata: { sseId?: string }) => void | Promise<void>;
  }): Promise<void> {
    if (input.fixtureId !== undefined) assertFixtureId(input.fixtureId);
    const url = new URL("/api/scores/stream", this.#baseUrl);
    if (input.fixtureId !== undefined) url.searchParams.set("fixtureId", String(input.fixtureId));
    const headers = this.#headers();
    headers.set("Accept", "text/event-stream");
    if (input.lastEventId) headers.set("Last-Event-ID", input.lastEventId);

    const response = await this.#fetch(url, {
      method: "GET",
      headers,
      redirect: "error",
      ...(input.signal ? { signal: input.signal } : {}),
    });
    if (!response.ok) throw new Error(`TxLINE stream failed with HTTP ${response.status}`);
    if (!response.body) throw new Error("TxLINE stream returned no body");

    const decoder = new TextDecoder();
    let buffer = "";
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (new TextEncoder().encode(block).byteLength > this.#maxSseFrameBytes) {
            throw new Error("TxLINE SSE frame exceeds size limit");
          }
          const message = parseSseBlock(block);
          if (message?.event !== "heartbeat" && message?.data) {
            const event = ScoreEventSchema.parse(JSON.parse(message.data));
            await input.onEvent(event, message.id ? { sseId: message.id } : {});
          }
          boundary = buffer.indexOf("\n\n");
        }
        if (new TextEncoder().encode(buffer).byteLength > this.#maxSseFrameBytes) {
          throw new Error("TxLINE SSE frame exceeds size limit");
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  #headers(): Headers {
    return new Headers({
      Authorization: `Bearer ${this.#guestJwt}`,
      "X-Api-Token": this.#apiToken,
    });
  }

  async #request(path: string, signal?: AbortSignal): Promise<Response> {
    const url = new URL(path, this.#baseUrl);
    const response = await this.#fetch(url, {
      method: "GET",
      headers: this.#headers(),
      redirect: "error",
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new Error(`TxLINE request failed with HTTP ${response.status}`);
    return response;
  }

  async #readJson(response: Response): Promise<unknown> {
    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > this.#maxResponseBytes) throw new Error("TxLINE response exceeds size limit");
    if (!response.body) throw new Error("TxLINE response returned no body");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let text = "";
    let receivedBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        receivedBytes += value.byteLength;
        if (receivedBytes > this.#maxResponseBytes) {
          await reader.cancel("response size limit exceeded");
          throw new Error("TxLINE response exceeds size limit");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
    return JSON.parse(text) as unknown;
  }
}
