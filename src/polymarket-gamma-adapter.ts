import { z } from "zod";
import {
  MarketSnapshotSchema,
  type MarketSnapshot,
} from "./market-observation.js";

const PolymarketMarketSchema = z
  .object({
    conditionId: z.string(),
    question: z.string().min(1),
    description: z.string().nullish(),
    resolutionSource: z.string().nullish(),
    endDate: z.string().datetime().nullish(),
    active: z.boolean().nullish(),
    closed: z.boolean().nullish(),
    updatedAt: z.string().datetime().nullish(),
    umaResolutionStatus: z.string().nullish(),
  })
  .passthrough();

const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_TIMEOUT_MS = 30_000;

function assertConditionId(conditionId: string): void {
  if (!/^0x[a-f0-9]{64}$/.test(conditionId)) {
    throw new TypeError("conditionId must be a lowercase 32-byte hex value");
  }
}

export interface PolymarketGammaMarketAdapterOptions {
  fetchImpl: typeof fetch;
  maxResponseBytes?: number;
  now?: () => Date;
  timeoutMs?: number;
}

/**
 * Local-only, read-only normalization of public Gamma market metadata.
 * This adapter grants no redistribution or execution authority and exposes no
 * CLOB, order, signing, wallet, deposit, settlement, or payment capability.
 */
export class PolymarketGammaMarketAdapter {
  readonly #fetch: typeof fetch;
  readonly #maxResponseBytes: number;
  readonly #now: () => Date;
  readonly #timeoutMs: number;

  constructor(options: PolymarketGammaMarketAdapterOptions) {
    this.#fetch = options.fetchImpl;
    this.#maxResponseBytes = options.maxResponseBytes ?? 512 * 1024;
    this.#now = options.now ?? (() => new Date());
    this.#timeoutMs = options.timeoutMs ?? 10_000;
    if (
      !Number.isSafeInteger(this.#maxResponseBytes) ||
      this.#maxResponseBytes < 1 ||
      this.#maxResponseBytes > MAX_RESPONSE_BYTES
    ) {
      throw new TypeError(
        `maxResponseBytes must be a positive integer no greater than ${MAX_RESPONSE_BYTES}`,
      );
    }
    if (
      !Number.isSafeInteger(this.#timeoutMs) ||
      this.#timeoutMs < 1 ||
      this.#timeoutMs > MAX_TIMEOUT_MS
    ) {
      throw new TypeError(
        `timeoutMs must be a positive integer no greater than ${MAX_TIMEOUT_MS}`,
      );
    }
  }

  async fetchSnapshot(
    conditionId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<MarketSnapshot> {
    assertConditionId(conditionId);
    options.signal?.throwIfAborted();
    const timeoutController = new AbortController();
    const timeout = setTimeout(() => {
      timeoutController.abort(new Error("Polymarket Gamma request timed out"));
    }, this.#timeoutMs);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutController.signal])
      : timeoutController.signal;
    try {
      const url = new URL("https://gamma-api.polymarket.com/markets");
      url.searchParams.set("condition_ids", conditionId);
      url.searchParams.set("limit", "2");
      const response = await this.#fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "error",
        credentials: "omit",
        signal,
      });
      if (!response.ok) {
        throw new Error(`Polymarket Gamma request failed with HTTP ${response.status}`);
      }
      const contentType = response.headers.get("content-type")
        ?.split(";", 1)[0]
        ?.trim()
        .toLowerCase();
      if (contentType !== "application/json") {
        throw new Error("Polymarket Gamma response must use application/json");
      }
      const payload = await this.#readJson(response, signal);
      if (!Array.isArray(payload)) {
        throw new Error("Polymarket Gamma response must be an array");
      }
      if (payload.length > 2) {
        throw new Error("Polymarket Gamma response exceeds item limit");
      }
      const markets = z.array(PolymarketMarketSchema).parse(payload);
      const matches = markets.filter((candidate) => candidate.conditionId === conditionId);
      if (markets.length !== 1 || matches.length !== 1) {
        throw new Error("Polymarket Gamma must return exactly one requested condition");
      }
      const market = matches[0]!;

      return MarketSnapshotSchema.parse({
        formatVersion: "market-snapshot/v1",
        acquisition: "public-rest",
        coverage: "point-in-time",
        provider: "polymarket",
        marketId: market.conditionId,
        observedAt: this.#now().toISOString(),
        ...(market.updatedAt ? { upstreamUpdatedAt: market.updatedAt } : {}),
        semantic: {
          question: market.question,
          ...(market.description ? { description: market.description } : {}),
          ...(market.resolutionSource
            ? { resolutionSource: market.resolutionSource }
            : {}),
          ...(market.endDate ? { closesAt: market.endDate } : {}),
          lifecycleStatus: market.closed
            ? "closed"
            : market.active
              ? "active"
              : "unknown",
          ...(market.umaResolutionStatus
            ? { resolutionStatus: market.umaResolutionStatus }
            : {}),
          provisional: true,
        },
      });
    } catch (error) {
      if (timeoutController.signal.aborted && !options.signal?.aborted) {
        throw new Error("Polymarket Gamma request timed out", { cause: error });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async #readJson(response: Response, signal: AbortSignal): Promise<unknown> {
    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > this.#maxResponseBytes) {
      throw new Error("Polymarket Gamma response exceeds size limit");
    }
    if (!response.body) throw new Error("Polymarket Gamma response returned no body");
    signal.throwIfAborted();
    const reader = response.body.getReader();
    const cancelOnAbort = () => {
      void reader.cancel(signal.reason);
    };
    signal.addEventListener("abort", cancelOnAbort, { once: true });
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
          throw new Error("Polymarket Gamma response exceeds size limit");
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener("abort", cancelOnAbort);
      reader.releaseLock();
    }
    if (!text.trim()) {
      throw new Error("Polymarket Gamma response returned an empty body");
    }
    try {
      return JSON.parse(text) as unknown;
    } catch (error) {
      throw new Error("Polymarket Gamma response contained invalid JSON", {
        cause: error,
      });
    }
  }
}
