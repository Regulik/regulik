import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test.for(["text", "json"])(
  "invalid deploy token stays private in %s output",
  (format) => {
    // Arrange
    const secret = "fake-deploy-secret";
    const args = [
      "run",
      "--allow-read",
      "--allow-env",
      "apps/cli/src/main.ts",
      "deploy",
      "main.ts",
    ];
    if (format === "json") args.push("--json");

    // Act
    const result = spawnSync("deno", args, {
      encoding: "utf8",
      env: {
        ...process.env,
        TINY_CLOUD_URL: "https://deploy.example.com",
        TINY_CLOUD_DEPLOY_TOKEN: secret + "\r\ninvalid",
      },
    });

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout + result.stderr).not.toContain(secret);
    const message = "Invalid TINY_CLOUD_DEPLOY_TOKEN";
    expect(result.stderr.trim()).toBe(
      format === "json" ? JSON.stringify({ error: message }) : "✗ " + message,
    );
  },
);
