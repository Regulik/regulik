import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function invoke(args: string[], token?: string) {
  return spawnSync("deno", [
    "run",
    "--no-prompt",
    "--allow-env",
    "apps/cli/src/main.ts",
    ...args,
    "--json",
  ], {
    encoding: "utf8",
    env: {
      ...process.env,
      CI: "1",
      TINY_CLOUD_DEPLOY_TOKEN: token,
      TINY_CLOUD_URL: "https://deploy.example.com",
    },
  });
}

test("login in CI fails before reading a profile", () => {
  // Arrange
  const args = ["auth", "login"];

  // Act
  const result = invoke(args);

  // Assert
  expect(result.status).toBe(1);
  expect(JSON.parse(result.stderr)).toEqual({
    error: "Login requires an interactive terminal",
  });
});

test.each([
  "--host pilot app list",
  "auth login --host pilot",
  "auth logout --host pilot",
  "app list --host pilot",
  "app status demo --host pilot",
  "app token create demo --host pilot",
  "deploy demo --host=pilot",
  "deploy demo worker.js --host pilot",
  "domain --host pilot origin",
  "domain origin --host pilot",
  "domain apps --host pilot",
  "domain origin --host=pilot",
  "domain apps --host=pilot",
  "domain origin admin.example.com --host pilot",
  "domain apps apps.example.com --host pilot",
])("%s rejects the host override before reading a profile", (input) => {
  // Arrange
  const args = input.split(" ");

  // Act
  const result = invoke(args);

  // Assert
  expect(result.status).toBe(1);
  expect(JSON.parse(result.stderr).error).toMatch(
    /^(Unknown option "--host"|Too many arguments: pilot)/,
  );
});

test.each(["app status", "app token create", "app token rotate", "deploy"])(
  "%s validates the name before reading a profile",
  (path) => {
    // Arrange
    const args = [...path.split(" "), "bad/name"];

    // Act
    const result = invoke(args);

    // Assert
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      error: "Invalid application name",
    });
  },
);

test.each(["demo worker.js", "--create"])(
  "token deployment rejects %s before reading a profile or bundling",
  (input) => {
    // Arrange
    const args = ["deploy", ...input.split(" ")];

    // Act
    const result = invoke(args, "test_token");

    // Assert
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      error: "Token mode expects deploy [file]",
    });
  },
);
