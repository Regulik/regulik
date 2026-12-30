import { existsSync } from "node:fs";
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base, vi } from "vitest";

const applied = JSON.stringify({
  releaseId: "first",
  revision: 1,
  status: "applied",
});

const test = base.extend<{ invocation: string }>({
  invocation: async ({ task: _task }, use) => {
    await using dir = await mkdtempDisposable(join(tmpdir(), "action test "));
    const binary = join(dir.path, "ruli");
    const marker = join(dir.path, "called");
    await writeFile(
      binary,
      `#!/bin/sh
set -eu
touch "$MARKER"
test "$#" = 2
test "$1" = deploy
test "$2" = --json
test "$REGULIK_URL" = https://deploy.example.com
test "$REGULIK_DEPLOY_TOKEN" = test-token
printf '%s\\n' "$REPLY"
exit "$EXIT_CODE"
`,
      { mode: 0o755 },
    );

    vi.resetModules();
    vi.stubEnv("RULI_BINARY", binary);
    vi.stubEnv("REGULIK_URL", "https://deploy.example.com");
    vi.stubEnv("REGULIK_DEPLOY_TOKEN", "test-token");
    vi.stubEnv("MARKER", marker);
    vi.stubEnv("REPLY", applied);
    vi.stubEnv("EXIT_CODE", "0");
    try {
      await use(marker);
    } finally {
      vi.unstubAllEnvs();
      vi.restoreAllMocks();
    }
  },
});

test("runs the selected CLI with credentials only in the environment", async ({ invocation }) => {
  // Arrange
  const log = vi.spyOn(console, "log").mockImplementation(() => {});

  // Act
  await import("../../../deploy/deploy.ts");

  // Assert
  expect(existsSync(invocation)).toBe(true);
  expect(log.mock.calls).toEqual([["Applied", "first", "revision", 1]]);
});

test.for(
  [
    ["RULI_BINARY", "", "Missing ruli binary"],
    ["REGULIK_DEPLOY_TOKEN", "", "Provide the HTTPS"],
    ["REGULIK_URL", "http://deploy.example.com", "Provide the HTTPS"],
  ] as const,
)(
  "rejects invalid %s before starting ruli",
  async ([name, value, message], { invocation }) => {
    // Arrange
    vi.stubEnv(name, value);

    // Act
    const run = import("../../../deploy/deploy.ts");

    // Assert
    await expect(run).rejects.toThrow(message);
    expect(existsSync(invocation)).toBe(false);
  },
);

test.for(
  [
    ["2", applied, "Deployment failed"],
    ["0", "bad json", "Invalid ruli response"],
    ["0", "{}", "Deployment did not return a release"],
  ] as const,
)(
  "rejects CLI exit %s with output %s",
  async ([code, reply, message], { invocation }) => {
    // Arrange
    vi.stubEnv("EXIT_CODE", code);
    vi.stubEnv("REPLY", reply);

    // Act
    const run = import("../../../deploy/deploy.ts");

    // Assert
    await expect(run).rejects.toThrow(message);
    expect(existsSync(invocation)).toBe(true);
  },
);
