import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["main.ts", "apps/gateway/src/**/*.ts", "packages/**/*.ts"],
      reporter: ["text", "lcov"],
    },
  },
});
