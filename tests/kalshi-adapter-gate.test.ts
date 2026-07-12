import { describe, expect, it, vi } from "vitest";
import * as matchflight from "../src/index.js";

interface TestKalshiGate {
  fetchSnapshot(marketId: string): Promise<never>;
  status(): Record<string, unknown>;
}

const KalshiMarketDataGate = (
  matchflight as unknown as {
    KalshiMarketDataGate: new (options?: { fetchImpl?: typeof fetch }) => TestKalshiGate;
  }
).KalshiMarketDataGate;

describe("KalshiMarketDataGate", () => {
  it("reports a synthetic-fixture-only capability status", () => {
    const gate = new KalshiMarketDataGate();

    expect(gate.status()).toEqual({
      provider: "kalshi",
      availability: "synthetic-fixture-only",
      reasonCode: "LICENSE_NOT_AUTHORIZED",
      networkEnabled: false,
      authentication: false,
      signing: false,
      websocket: false,
      trading: false,
      orders: false,
      wallet: false,
      deposits: false,
      settlement: false,
      payments: false,
    });
  });

  it("throws the license gate before fetch can run", async () => {
    const fetchImpl = vi.fn(async () => new Response("[]", { status: 200 }));
    const gate = new KalshiMarketDataGate({ fetchImpl: fetchImpl as typeof fetch });

    await expect(gate.fetchSnapshot("KXSOCCER-TEST")).rejects.toMatchObject({
      code: "LICENSE_NOT_AUTHORIZED",
      message: "LICENSE_NOT_AUTHORIZED",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
