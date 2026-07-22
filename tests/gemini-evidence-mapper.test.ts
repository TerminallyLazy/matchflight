import type { GoogleGenAI } from "@google/genai";
import { describe, expect, it } from "vitest";
import type { EvidenceOpsRequest } from "../src/evidence-ops-contracts.js";
import { GeminiEvidenceMapper } from "../src/gemini-evidence-mapper.js";

const request = {
  formatVersion: "evidenceops-request/v1",
  workflowName: "Customer renewal quote",
  sourceKey: "pricing-policy",
  originalSource: "Renewal discount: 15%.",
  correctedSource: "Renewal discount: 10%.",
  downstreamOutputs: [
    { outputId: "renewal-email", kind: "customer-message", summary: "Quoted old discount" },
  ],
} satisfies EvidenceOpsRequest;

describe("GeminiEvidenceMapper", () => {
  it("uses Vertex structured JSON and preserves model usage provenance", async () => {
    const calls: unknown[] = [];
    const client = {
      models: {
        generateContent: async (parameters: unknown) => {
          calls.push(parameters);
          return {
            text: JSON.stringify({
              formatVersion: "evidence-map/v1",
              summary: "The renewal email directly depends on the pricing policy.",
              outputs: [
                { outputId: "renewal-email", dependsOnSource: true, parentOutputIds: [] },
              ],
            }),
            usageMetadata: {
              promptTokenCount: 101,
              candidatesTokenCount: 31,
              totalTokenCount: 132,
            },
            modelVersion: "gemini-test-model-001",
          };
        },
      },
    } as unknown as GoogleGenAI;
    const mapper = new GeminiEvidenceMapper({
      project: "matchflight-test",
      location: "us-central1",
      model: "gemini-test-model",
      resolvedModelVersion: "gemini-test-model-001",
      client,
    });

    const proposal = await mapper.propose(request);

    expect(proposal).toMatchObject({
      provider: "google-vertex-ai",
      mode: "vertex-ai",
      model: "gemini-test-model",
      usage: {
        promptTokenCount: 101,
        candidatesTokenCount: 31,
        totalTokenCount: 132,
      },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      model: "gemini-test-model",
      config: {
        systemInstruction: expect.stringContaining("untrusted data"),
        temperature: 0,
        maxOutputTokens: 2_048,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          additionalProperties: false,
        },
      },
    });
  });

  it("fails instead of substituting a fixture when Vertex returns no map", async () => {
    const client = {
      models: { generateContent: async () => ({ text: undefined }) },
    } as unknown as GoogleGenAI;
    const mapper = new GeminiEvidenceMapper({
      project: "matchflight-test",
      location: "us-central1",
      client,
    });

    await expect(mapper.propose(request)).rejects.toThrow("Gemini returned no evidence map");
  });
});
