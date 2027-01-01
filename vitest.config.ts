import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The documentation site has its own dependencies and build: test:docs.
    exclude: [...configDefaults.exclude, "apps/docs/**"],
    coverage: {
      provider: "v8",
      include: [
        "main.ts",
        "deploy/**/*.ts",
        "apps/control/src/**/*.ts",
        "apps/cli/src/*/domain/**/*.ts",
        "apps/gateway/src/**/*.ts",
        "packages/**/*.ts",
      ],
      reporter: ["text", "lcov"],
    },
  },
});
