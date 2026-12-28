import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

function invoke(...args: string[]) {
  return spawnSync("deno", [
    "run",
    "--no-prompt",
    "apps/cli/src/main.ts",
    ...args,
  ], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
}

test.each([
  ["ruli", ["host", "auth", "app", "deploy", "version"]],
  ["ruli host", ["add", "list", "use"]],
  ["ruli auth", ["login", "logout"]],
  ["ruli domain", ["origin", "apps"]],
  ["ruli app", ["list", "status", "token"]],
  ["ruli app token", ["create", "rotate"]],
])("%s shows its subcommands without permissions", (path, commands) => {
  // Arrange
  const args = path.split(" ").slice(1);

  // Act
  const result = invoke(...args, "--help");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  const menu = result.stdout.split("Commands:")[1];
  for (const command of commands) {
    expect(menu).toMatch(new RegExp(`^ +${command}\\s`, "m"));
  }
});

test.each([
  [
    "host add",
    " <name> --url <origin>",
    "pilot --url https://deploy.example.com",
  ],
  ["host list", "", "--json"],
  ["host use", " <name>", "pilot"],
  ["auth login", "", "--json"],
  ["auth logout", "", "--json"],
  ["domain origin", " [origin]", "admin.example.com"],
  ["domain apps", " [domain]", "example-apps.net"],
  ["app list", "", "--json"],
  ["app status", " <name>", "demo"],
  ["app token create", " <name>", "demo --create"],
  ["app token rotate", " <name>", "demo"],
  ["deploy", " [name] [file]", "./dist/worker.js"],
  ["version", "", "--json"],
])(
  "ruli %s provides usage and an example without permissions",
  (path, usage, example) => {
    // Arrange
    const args = path.split(" ");

    // Act
    const result = invoke(...args, "--help");

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout.trim().split("\n")[0]?.trim()).toMatch(/^Usage:\s+/);
    expect(result.stdout.trim().split("\n")[0]?.trim()).toContain(
      `ruli ${path}${usage}`,
    );
    expect(result.stdout).not.toContain("--host");
    expect(result.stdout).toContain(`ruli ${path} ${example}`);
  },
);

test("a bare group shows the same help as -h", () => {
  // Arrange
  const help = invoke("host", "-h");

  // Act
  const result = invoke("host");

  // Assert
  expect(result.status).toBe(0);
  expect(result.stdout).toBe(help.stdout);
});

test("version displays build details in a plain card when piped", () => {
  // Arrange
  const architecture = process.arch === "arm64" ? "arm64" : "amd64";

  // Act
  const result = invoke("version");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe(`
  ruli 0.0.0
    Commit         source
    Platform       ${process.platform}
    Architecture   ${architecture}

`);
});

test("version preserves the JSON build fields", () => {
  // Arrange
  const architecture = process.arch === "arm64" ? "arm64" : "amd64";

  // Act
  const result = invoke("version", "--json");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toEqual({
    version: "0.0.0",
    commit: "source",
    platform: process.platform,
    architecture,
  });
});

test("the version flag retains its one-line output", () => {
  // Arrange
  const flag = "--version";

  // Act
  const result = invoke(flag);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe("ruli 0.0.0\n");
});
