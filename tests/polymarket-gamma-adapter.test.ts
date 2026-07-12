import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import * as matchflight from "../src/index.js";

const CONDITION_ID =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

interface TestPolymarketAdapter {
  fetchSnapshot(conditionId: string, options?: { signal?: AbortSignal }): Promise<unknown>;
}

const PolymarketGammaMarketAdapter = (
  matchflight as unknown as {
    PolymarketGammaMarketAdapter: new (options: {
      fetchImpl: typeof fetch;
      maxResponseBytes?: number;
      now: () => Date;
      timeoutMs?: number;
    }) => TestPolymarketAdapter;
  }
).PolymarketGammaMarketAdapter;

function gammaResponse(): string {
  return readFileSync(
    new URL("../fixtures/markets/polymarket-gamma-response.json", import.meta.url),
    "utf8",
  );
}

describe("PolymarketGammaMarketAdapter", () => {
  it("normalizes only minimal market metadata", async () => {
    const fetchImpl = vi.fn(async () => new Response(gammaResponse(), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }));
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: fetchImpl as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).resolves.toEqual({
      formatVersion: "market-snapshot/v1",
      acquisition: "public-rest",
      coverage: "point-in-time",
      provider: "polymarket",
      marketId: CONDITION_ID,
      observedAt: "2026-07-10T20:00:00.000Z",
      upstreamUpdatedAt: "2026-07-10T19:59:00.000Z",
      semantic: {
        question: "Will Example FC win?",
        description: "Synthetic market metadata used only for adapter tests.",
        resolutionSource: "Synthetic official source.",
        closesAt: "2026-07-10T22:00:00.000Z",
        lifecycleStatus: "active",
        resolutionStatus: "proposed",
        provisional: true,
      },
    });
  });

  it("uses only the exact public Gamma GET endpoint", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(url.origin).toBe("https://gamma-api.polymarket.com");
      expect(url.pathname).toBe("/markets");
      expect([...url.searchParams.entries()]).toEqual([
        ["condition_ids", CONDITION_ID],
        ["limit", "2"],
      ]);
      expect(init?.method).toBe("GET");
      expect(init?.redirect).toBe("error");
      expect(init?.credentials).toBe("omit");
      const headers = new Headers(init?.headers);
      expect([...headers.entries()]).toEqual([["accept", "application/json"]]);
      expect(headers.has("authorization")).toBe(false);
      expect(headers.has("cookie")).toBe(false);
      return new Response(gammaResponse(), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: fetchImpl as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await adapter.fetchSnapshot(CONDITION_ID);

    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("rejects a path-like condition identifier before fetch", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error("fetch must not be called");
    });
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: fetchImpl as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot("../../clob/orders?side=BUY")).rejects.toThrow(
      /condition/i,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects a response above the item limit", async () => {
    const [market] = JSON.parse(gammaResponse()) as Array<Record<string, unknown>>;
    const payload = [
      market,
      { ...market, conditionId: `0x${"2".repeat(64)}` },
      { ...market, conditionId: `0x${"3".repeat(64)}` },
    ];
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/item limit/i);
  });

  it("rejects duplicate records for the requested condition", async () => {
    const [market] = JSON.parse(gammaResponse()) as Array<Record<string, unknown>>;
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(JSON.stringify([
        market,
        { ...market, question: "Conflicting duplicate question" },
      ]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/exactly one/i);
  });

  it("rejects an unrelated record alongside the requested condition", async () => {
    const [market] = JSON.parse(gammaResponse()) as Array<Record<string, unknown>>;
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(JSON.stringify([
        market,
        { ...market, conditionId: `0x${"2".repeat(64)}` },
      ]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/exactly one/i);
  });

  it("stops reading a chunked response above the byte limit", async () => {
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(gammaResponse(), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      maxResponseBytes: 64,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/size limit/i);
  });

  it("aborts a request that exceeds its timeout", async () => {
    const fetchImpl = vi.fn((
      _input: string | URL | Request,
      init?: RequestInit,
    ) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(init.signal?.reason);
      }, { once: true });
    }));
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: fetchImpl as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
      timeoutMs: 5,
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/timed out/i);
  });

  it("aborts a response body that stalls after headers", async () => {
    const stalledBody = new ReadableStream<Uint8Array>({});
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(stalledBody, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
      timeoutMs: 5,
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/timed out/i);
  }, 200);

  it("preserves a caller abort instead of reporting a timeout", async () => {
    const fetchImpl = vi.fn((
      _input: string | URL | Request,
      init?: RequestInit,
    ) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => {
        reject(init.signal?.reason);
      }, { once: true });
    }));
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: fetchImpl as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
      timeoutMs: 1_000,
    });
    const controller = new AbortController();
    const pending = adapter.fetchSnapshot(CONDITION_ID, { signal: controller.signal });

    controller.abort(new Error("caller stopped request"));

    await expect(pending).rejects.toThrow("caller stopped request");
  });

  it("rejects a non-JSON response content type", async () => {
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response(gammaResponse(), {
        status: 200,
        headers: { "Content-Type": "text/html" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/application\/json/i);
  });

  it("rejects malformed JSON with a bounded adapter error", async () => {
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response("{", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/invalid JSON/i);
  });

  it("rejects an empty response body", async () => {
    const adapter = new PolymarketGammaMarketAdapter({
      fetchImpl: (async () => new Response("", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    });

    await expect(adapter.fetchSnapshot(CONDITION_ID)).rejects.toThrow(/empty body/i);
  });

  it("rejects disabled or unbounded resource limits", () => {
    const fetchImpl = (async () => new Response("[]", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

    expect(() => new PolymarketGammaMarketAdapter({
      fetchImpl,
      maxResponseBytes: 0,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    })).toThrow(/maxResponseBytes/i);
    expect(() => new PolymarketGammaMarketAdapter({
      fetchImpl,
      maxResponseBytes: 1_048_577,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
    })).toThrow(/maxResponseBytes/i);
    expect(() => new PolymarketGammaMarketAdapter({
      fetchImpl,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
      timeoutMs: Number.POSITIVE_INFINITY,
    })).toThrow(/timeoutMs/i);
    expect(() => new PolymarketGammaMarketAdapter({
      fetchImpl,
      now: () => new Date("2026-07-10T20:00:00.000Z"),
      timeoutMs: 30_001,
    })).toThrow(/timeoutMs/i);
  });
});
