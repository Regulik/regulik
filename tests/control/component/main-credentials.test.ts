import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { mkdtempDisposable } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to allocate port");
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}

function makeCredentialsDirectory(
  path: string,
  domains?: { origin?: string; domain?: string },
) {
  const credentials = join(path, "credentials");
  mkdirSync(credentials, { mode: 0o700 });
  writeFileSync(
    join(credentials, "auth-secret"),
    randomBytes(32).toString("hex"),
    { mode: 0o600 },
  );
  writeFileSync(join(credentials, "admin-email"), "admin@example.com\n", {
    mode: 0o600,
  });
  writeFileSync(join(credentials, "admin-password"), "test-password-m2\n", {
    mode: 0o600,
  });
  if (domains?.origin !== undefined) {
    writeFileSync(join(credentials, "control-origin"), domains.origin + "\n", {
      mode: 0o600,
    });
  }
  if (domains?.domain !== undefined) {
    writeFileSync(join(credentials, "apps-domain"), domains.domain + "\n", {
      mode: 0o600,
    });
  }
  return credentials;
}

async function runControl(
  database: string,
  credentials: string,
  whileHealthy?: (port: number) => Promise<void>,
  extraEnv: Record<string, string> = {},
): Promise<{ healthy: boolean; output: string }> {
  const port = await freePort();
  const child = spawn(process.execPath, ["apps/control/src/main.ts"], {
    env: {
      ...process.env,
      DATABASE_PATH: database,
      CREDENTIALS_DIRECTORY: credentials,
      PORT: String(port),
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));

  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", resolve)
  );

  try {
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        await exited;
        return { healthy: false, output };
      }
      const response = await fetch(`http://127.0.0.1:${port}/health`).catch(
        () => undefined,
      );
      if (response?.ok) {
        await whileHealthy?.(port);
        return { healthy: true, output };
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error("Control did not become healthy: " + output);
  } finally {
    child.kill("SIGKILL");
    await exited;
  }
}

test("main.ts initializes installation from credential files and ignores legacy env vars", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-main-creds-"),
  );
  const database = join(directory.path, "control.db");
  const credentials = makeCredentialsDirectory(directory.path, {
    origin: "control.example.test:8443",
    domain: "apps.example.test",
  });

  // Act
  let storedCountAtStartup = -1;
  const first = await runControl(
    database,
    credentials,
    async (port) => {
      const before = openDatabase(database);
      storedCountAtStartup = before.$client.prepare(
        "SELECT count(*) FROM installation",
      ).pluck().get() as number;
      before.$client.close();

      const origin = "https://control.example.test:8443";
      const response = await fetch(
        `http://127.0.0.1:${port}/api/auth/sign-in/email`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", origin },
          body: JSON.stringify({
            email: "admin@example.com",
            password: "test-password-m2",
          }),
        },
      );
      await response.body?.cancel();
      if (response.status !== 200) {
        throw new Error("First login failed with HTTP " + response.status);
      }
    },
    {
      TINY_CLOUD_URL: "https://env-origin.example.test",
      APPS_DOMAIN: "env-domain.test",
    },
  );
  const db = openDatabase(database);
  const stored = db.$client.prepare(
    "SELECT control_origin, applications_domain FROM installation",
  ).get();
  db.$client.close();

  rmSync(join(credentials, "control-origin"));
  rmSync(join(credentials, "apps-domain"));
  const second = await runControl(database, credentials);

  // Assert
  expect(first.healthy).toBe(true);
  expect(storedCountAtStartup).toBe(1);
  expect(stored).toEqual({
    control_origin: "control.example.test:8443",
    applications_domain: "apps.example.test",
  });
  expect(second.healthy).toBe(true);
});

test("main.ts rejects an unsafe control-origin file even when settings are stored", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-main-unsafe-"),
  );
  const database = join(directory.path, "control.db");
  const credentials = makeCredentialsDirectory(directory.path, {
    origin: "control.example.test",
    domain: "apps.example.test",
  });
  await runControl(database, credentials);
  chmodSync(join(credentials, "control-origin"), 0o644);

  // Act
  const restarted = await runControl(database, credentials);

  // Assert
  expect(restarted.healthy).toBe(false);
  expect(restarted.output).toContain("Unsafe credential file control-origin");
});

test("main.ts rejects an invalid apps-domain credential value without saving settings", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-main-invalid-"),
  );
  const database = join(directory.path, "control.db");
  const credentials = makeCredentialsDirectory(directory.path, {
    origin: "control.example.test",
    domain: "Bad_Domain",
  });

  // Act
  const started = await runControl(database, credentials);

  // Assert
  expect(started.healthy).toBe(false);
  expect(started.output).toContain("Invalid initial installation settings");
  const db = openDatabase(database);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  expect(db.$client.prepare("SELECT count(*) FROM installation").pluck().get())
    .toBe(0);
});

test("main.ts rejects apps-domain file without control-origin", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-main-domain-only-"),
  );
  const database = join(directory.path, "control.db");
  const credentials = makeCredentialsDirectory(directory.path, {
    domain: "custom-apps.example.test",
  });

  // Act
  const started = await runControl(database, credentials);

  // Assert
  expect(started.healthy).toBe(false);
  expect(started.output).toContain("control-origin and apps-domain");
  const db = openDatabase(database);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  expect(db.$client.prepare("SELECT count(*) FROM installation").pluck().get())
    .toBe(0);
});

test("main.ts rejects a control-origin file that includes https scheme", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-main-scheme-origin-"),
  );
  const database = join(directory.path, "control.db");
  const credentials = makeCredentialsDirectory(directory.path, {
    origin: "https://control.example.test",
    domain: "apps.example.test",
  });

  // Act
  const started = await runControl(database, credentials);

  // Assert
  expect(started.healthy).toBe(false);
  expect(started.output).toContain("Invalid initial installation settings");
  const db = openDatabase(database);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  expect(db.$client.prepare("SELECT count(*) FROM installation").pluck().get())
    .toBe(0);
});
