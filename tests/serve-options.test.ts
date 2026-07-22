import { describe, expect, it } from "vitest";
import {
  resolveOptionalBoolean,
  resolveServeBinding,
} from "../src/serve-options.js";

it("accepts only explicit deployment booleans", () => {
  expect(resolveOptionalBoolean(undefined, "FEATURE_FLAG")).toBe(false);
  expect(resolveOptionalBoolean("true", "FEATURE_FLAG")).toBe(true);
  expect(resolveOptionalBoolean("false", "FEATURE_FLAG")).toBe(false);
  expect(() => resolveOptionalBoolean("1", "FEATURE_FLAG")).toThrow(
    "FEATURE_FLAG must be true or false",
  );
});

describe("resolveServeBinding", () => {
  it("keeps the local server loopback-only by default", () => {
    expect(resolveServeBinding([], {})).toEqual({ host: "127.0.0.1", port: 4174 });
  });

  it("uses standard deployment host and port environment variables", () => {
    expect(resolveServeBinding([], { HOST: "0.0.0.0", PORT: "8080" })).toEqual({
      host: "0.0.0.0",
      port: 8080,
    });
  });

  it("lets explicit flags override the deployment environment", () => {
    expect(
      resolveServeBinding(
        ["--host", "127.0.0.2", "--port", "9000"],
        { HOST: "0.0.0.0", PORT: "8080" },
      ),
    ).toEqual({ host: "127.0.0.2", port: 9000 });
  });

  it("rejects invalid deployment ports", () => {
    expect(() => resolveServeBinding([], { PORT: "0" })).toThrow("port must be 1-65535");
  });
});
