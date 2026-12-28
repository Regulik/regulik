import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, test } from "vitest";

test("default bundle comes from the Git root including its trailing space", async () => {
  // Arrange
  await using root = await mkdtempDisposable(join(tmpdir(), "regulik-cli-"));
  const neighbor = join(root.path, "project");
  const current = neighbor + " ";
  for (const dir of [neighbor, current]) {
    execFileSync("git", ["init", "--quiet", dir]);
    await mkdir(join(dir, "dist"));
    await writeFile(
      join(dir, "dist", "worker.js"),
      dir === current ? "current" : "neighbor",
    );
  }
  const moduleUrl = new URL(
    "../../../apps/cli/src/deployments/infra/bundle.ts",
    import.meta.url,
  );

  // Act
  const output = execFileSync("deno", [
    "eval",
    `import { bundle } from "${moduleUrl.href}"; Deno.stdout.writeSync(bundle());`,
  ], {
    cwd: join(current, "dist"),
    encoding: "utf8",
  });

  // Assert
  expect(output).toBe("current");
});

function deploy(cwd: string, args: string[], token?: string) {
  return spawnSync("deno", [
    "run",
    "--no-prompt",
    "--allow-read",
    "--allow-run=git",
    "--allow-env",
    resolve("apps/cli/src/main.ts"),
    "deploy",
    ...args,
  ], {
    cwd,
    encoding: "utf8",
    env: {
      ...process.env,
      TINY_CLOUD_DEPLOY_TOKEN: token,
      TINY_CLOUD_URL: "https://deploy.example.com",
    },
  });
}

test("missing default worker reports the Git root path before accessing a profile", async () => {
  // Arrange
  await using root = await mkdtempDisposable(join(tmpdir(), "ruli-worker-"));
  execFileSync("git", ["init", "--quiet", root.path]);
  const nested = join(root.path, "nested");
  await mkdir(nested);

  // Act
  const result = deploy(nested, ["test-2"]);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("✗ Worker file not found");
  expect(result.stderr).toContain(join(root.path, "dist", "worker.js"));
  expect(result.stderr).toContain("$ ruli deploy test-2 ./path/to/worker.js");
  expect(result.stderr).not.toContain("os error");
});

test("deploy outside Git suggests a file without a name in token mode", async () => {
  // Arrange
  await using root = await mkdtempDisposable(join(tmpdir(), "ruli-worker-"));

  // Act
  const result = deploy(root.path, [], "private-token");

  // Assert
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Cannot locate the Git root");
  expect(result.stderr).toContain("$ ruli deploy ./path/to/worker.js");
  expect(result.stderr).not.toContain("private-token");
});

test("explicit missing worker returns a single JSON error", async () => {
  // Arrange
  await using root = await mkdtempDisposable(join(tmpdir(), "ruli-worker-"));

  // Act
  const result = deploy(root.path, ["demo", "custom.js", "--json"]);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({
    error: expect.stringContaining("custom.js"),
  });
});

test.for([
  { size: 0, message: "Worker file is empty" },
  { size: 1000001, message: "Worker file exceeds the limit" },
])(
  "deploy rejects a worker of $size bytes before registration",
  async ({ size, message }) => {
    // Arrange
    await using root = await mkdtempDisposable(join(tmpdir(), "ruli-worker-"));
    await writeFile(join(root.path, "worker.js"), new Uint8Array(size));

    // Act
    const result = deploy(root.path, ["demo", "worker.js", "--create"]);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stderr).toContain(
      "$ ruli deploy demo ./path/to/worker.js --create",
    );
  },
);
