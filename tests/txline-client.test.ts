import { describe, expect, it, vi } from "vitest";
import { TxLineClient, parseSseText } from "../src/txline-client.js";

const scoreEvent = {
  fixtureId: 2607001,
  gameState: "H1",
  startTime: 1783702800000,
  isTeam: true,
  fixtureGroupId: 6001,
  competitionId: 72,
  countryId: 0,
  sportId: 1,
  participant1IsHome: true,
  participant2Id: 1002,
  participant1Id: 1001,
  action: "kickoff",
  id: 1,
  ts: 1783706400000,
  connectionId: 91,
  seq: 40,
};

describe("TxLineClient", () => {
  it("rejects non-TxLINE origins and paths", () => {
    expect(() => new TxLineClient({ baseUrl: "https://example.com", guestJwt: "jwt", apiToken: "api" })).toThrow(/allowlisted/);
    expect(() => new TxLineClient({ baseUrl: "https://txline.txodds.com/api", guestJwt: "jwt", apiToken: "api" })).toThrow(/no path/);
  });

  it("uses both required credentials without exposing activation or signing", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe("https://txline-dev.txodds.com/api/scores/historical/2607001");
      const headers = new Headers(init?.headers);
      expect(headers.get("Authorization")).toBe("Bearer guest-secret");
      expect(headers.get("X-Api-Token")).toBe("api-secret");
      expect(init?.redirect).toBe("error");
      return new Response(JSON.stringify([scoreEvent]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const client = new TxLineClient({
      baseUrl: "https://txline-dev.txodds.com",
      guestJwt: "guest-secret",
      apiToken: "api-secret",
      fetchImpl: fetchImpl as typeof fetch,
    });

    const result = await client.fetchHistorical(2607001);
    expect(result).toEqual([{ source: "txline-historical", event: scoreEvent }]);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("parses SSE data messages and ignores heartbeats", async () => {
    const body = [
      "event: heartbeat\ndata: {\"Ts\":1783706400000}\n\n",
      `id: 1783706400000:0\ndata: ${JSON.stringify(scoreEvent)}\n\n`,
    ].join("");
    const fetchImpl = vi.fn(async () => new Response(body, {
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
    }));
    const client = new TxLineClient({
      baseUrl: "https://txline.txodds.com",
      guestJwt: "jwt",
      apiToken: "api",
      fetchImpl: fetchImpl as typeof fetch,
    });
    const received: unknown[] = [];

    await client.streamScores({
      fixtureId: 2607001,
      lastEventId: "prior:0",
      onEvent: (event, metadata) => received.push({ event, metadata }),
    });

    expect(received).toEqual([{ event: scoreEvent, metadata: { sseId: "1783706400000:0" } }]);
    const init = fetchImpl.mock.calls[0]?.[1] as RequestInit;
    const headers = new Headers(init.headers);
    expect(headers.get("Last-Event-ID")).toBe("prior:0");
    expect(headers.get("Accept")).toBe("text/event-stream");
    expect(init.redirect).toBe("error");
  });

  it("enforces response byte limits", async () => {
    const client = new TxLineClient({
      baseUrl: "https://txline.txodds.com",
      guestJwt: "jwt",
      apiToken: "api",
      maxResponseBytes: 10,
      fetchImpl: (async () => new Response(JSON.stringify([scoreEvent]), { status: 200 })) as typeof fetch,
    });
    await expect(client.fetchHistorical(2607001)).rejects.toThrow(/size limit/);
  });

  it("rejects an unterminated SSE frame before its buffer can grow without bound", async () => {
    const client = new TxLineClient({
      baseUrl: "https://txline.txodds.com",
      guestJwt: "jwt",
      apiToken: "api",
      maxSseFrameBytes: 64,
      fetchImpl: (async () => new Response(`data: ${"x".repeat(128)}`, {
        status: 200,
        headers: { "Content-Type": "text/event-stream" },
      })) as typeof fetch,
    });

    await expect(client.streamScores({ onEvent: () => undefined })).rejects.toThrow(/SSE frame exceeds size limit/);
  });
});

describe("parseSseText", () => {
  it("supports comments and multi-line data", () => {
    expect(parseSseText(": connected\nid: 1\nevent: message\ndata: first\ndata: second\n\n")).toEqual([
      { id: "1", event: "message", data: "first\nsecond" },
    ]);
  });
});
