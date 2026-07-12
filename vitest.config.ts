import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    exclude: [...configDefaults.exclude, "tests/browser/**"],
    coverage: {
      reporter: ["text", "json-summary"],
    },
    environment: "node",
  },
});
