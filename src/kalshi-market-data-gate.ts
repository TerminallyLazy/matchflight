export const KALSHI_LICENSE_NOT_AUTHORIZED = "LICENSE_NOT_AUTHORIZED" as const;

export class KalshiLicenseNotAuthorizedError extends Error {
  readonly code = KALSHI_LICENSE_NOT_AUTHORIZED;

  constructor() {
    super(KALSHI_LICENSE_NOT_AUTHORIZED);
    this.name = "KalshiLicenseNotAuthorizedError";
  }
}

/** Network access is intentionally unavailable until the operator authorizes it. */
export class KalshiMarketDataGate {
  constructor(_options: { fetchImpl?: typeof fetch } = {}) {}

  async fetchSnapshot(_marketId: string): Promise<never> {
    throw new KalshiLicenseNotAuthorizedError();
  }

  status(): {
    provider: "kalshi";
    availability: "synthetic-fixture-only";
    reasonCode: typeof KALSHI_LICENSE_NOT_AUTHORIZED;
    networkEnabled: false;
    authentication: false;
    signing: false;
    websocket: false;
    trading: false;
    orders: false;
    wallet: false;
    deposits: false;
    settlement: false;
    payments: false;
  } {
    return {
      provider: "kalshi",
      availability: "synthetic-fixture-only",
      reasonCode: KALSHI_LICENSE_NOT_AUTHORIZED,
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
    };
  }
}
