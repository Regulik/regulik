import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { authConfig } from "../support/auth.ts";
import type SqliteDatabase from "better-sqlite3";
import { execFile } from "node:child_process";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inspect, promisify } from "node:util";
import { getMigrations } from "better-auth/db/migration";
import { expect, test } from "vitest";
import {
  bootstrapOperator,
  operatorAuth,
} from "../../../apps/control/src/operator/infra/auth/better-auth.ts";
import { server } from "../../../apps/control/src/server.ts";
import {
  initializeDatabase,
  openDatabase,
} from "../../../apps/control/src/shared/infra/persistence/database.ts";

test("two Control processes share one first bootstrap and registration", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "bootstrap-"));
  const path = join(dir.path, "control.db");
  const start = () =>
    promisify(execFile)(process.execPath, [
      "--input-type=module",
      "-e",
      `
    import { initializeDatabase } from "./apps/control/src/shared/infra/persistence/database.ts";
    import { server } from "./apps/control/src/server.ts";
    import { ApplicationService } from "./apps/control/src/applications/service/application-service.ts";
    import { createApplicationRepository, createArtifactService, createReleaseService, createPublicationService } from "./apps/control/src/composition.ts";
    const db = await initializeDatabase(process.argv[1], async db => {
      await server(db, {
        artifactsDirectory: "/dev/null/artifacts",
        gatewayUrl: "http://127.0.0.1:1",
        routesDirectory: "/dev/null/routes",
        initialDomains: {
          origin: "deploy.example.com",
          domain: "apps.example.com",
        },
        secret: "a-long-local-test-secret-for-bootstrap-12345678",
        bootstrap() {
          console.log("bootstrap");
          return { email: "admin@example.com", password: "test-password-m2" };
        },
      });
      return db;
    });
    const apps = new ApplicationService(createApplicationRepository(db), {
      applicationsDomain: () => "apps.example.com",
    }, { artifacts: createArtifactService(db, "/dev/null/artifacts"), releases: createReleaseService(db, "http://127.0.0.1:1"), publication: createPublicationService(db, "/dev/null/routes", "http://127.0.0.1:1") });
    apps.createToken("demo", true, "01900000-0000-7000-8000-" + String(process.pid).padStart(12, "0"));
    console.log(apps.get("demo").id);
    db.$client.close();
  `,
      path,
    ]);

  // Act
  const results = await Promise.all([start(), start()]);

  // Assert
  const lines = results.map(({ stdout }) => stdout.trim().split("\n"));
  expect(lines.flat().filter((line) => line === "bootstrap")).toHaveLength(1);
  expect(lines[0]?.at(-1)).toBe(lines[1]?.at(-1));
  const db = openDatabase(path);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  expect(db.$client.prepare('SELECT id FROM "user"').all()).toHaveLength(1);
  expect(db.$client.prepare("SELECT id FROM applications").all()).toHaveLength(
    1,
  );
});

test("initial migration creates the current application schema", () => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };

  // Act
  const tables = db.$client.prepare(`
    SELECT name FROM sqlite_master
    WHERE type = 'table' AND name IN ('applications', 'credentials', 'domain_bindings', 'token_operations')
    ORDER BY name
  `).pluck().all();
  const applicationColumns = db.$client.prepare(
    "PRAGMA table_info(applications)",
  ).all();
  const bindingColumns = db.$client.prepare(
    "PRAGMA table_info(domain_bindings)",
  ).all();

  // Assert
  expect(tables).toEqual([
    "applications",
    "credentials",
    "domain_bindings",
    "token_operations",
  ]);
  expect(applicationColumns).toMatchObject([
    { name: "id", type: "TEXT" },
    { name: "name", type: "TEXT" },
    { name: "active_release_id", type: "TEXT" },
    { name: "revision", type: "INTEGER", dflt_value: "0" },
    { name: "token_generation", type: "INTEGER", dflt_value: "0" },
    { name: "created_at", type: "INTEGER", dflt_value: "0" },
  ]);
  expect(bindingColumns).toMatchObject([
    { name: "id", type: "TEXT" },
    { name: "application_id", type: "TEXT" },
    { name: "hostname", type: "TEXT" },
    { name: "kind", type: "TEXT", dflt_value: "'primary'" },
    { name: "state", type: "TEXT", dflt_value: "'pending'" },
    { name: "revision", type: "INTEGER", dflt_value: "0" },
    { name: "created_at", type: "INTEGER", dflt_value: "0" },
  ]);
});

test("Drizzle provisions the complete Better Auth schema", async () => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  const { auth } = operatorAuth(
    db,
    authConfig(
      "deploy.example.com",
      "a-long-local-test-secret-for-bootstrap-12345678",
    ),
  );

  // Act
  const plan = await getMigrations(auth.options);

  // Assert
  expect(plan).toMatchObject({
    toBeCreated: [],
    toBeAdded: [],
    toBeAddedIndexes: [],
    schemaProblems: [],
    unsafeChanges: [],
  });
});

test("bootstrap creates an admin alongside users without a role", async () => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  const { auth } = operatorAuth(
    db,
    authConfig(
      "deploy.example.com",
      "a-long-local-test-secret-for-bootstrap-12345678",
    ),
  );
  db.$client.prepare(`
    INSERT INTO "user" (id, name, email, emailVerified, createdAt, updatedAt)
    VALUES ('first', 'User', 'first@example.com', 0, 0, 0)
  `).run();

  // Act
  await bootstrapOperator(db, auth, () => ({
    email: "admin@example.com",
    password: "test-password-m2",
  }));

  // Assert
  expect(
    db.$client.prepare('SELECT role FROM "user" ORDER BY role').pluck().all(),
  ).toEqual([null, "admin"]);
});

test("a rejected auth secret does not appear in the startup error", async () => {
  // Arrange
  const db = openDatabase(":memory:");
  const secret = "too-short-secret";

  // Act
  const error = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => ({ email: "admin@example.com", password: "unused" }),
  }).catch((error: unknown) => error);
  db.$client.close();

  // Assert
  expect(error).toEqual(new Error("Invalid control configuration"));
  expect(inspect(error, { depth: null })).not.toContain(secret);
});

test("initializeDatabase returns the callback result and releases the startup lock", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "initialize-db-"));
  const path = join(dir.path, "control.db");

  // Act
  const tableCount = await initializeDatabase(path, (db) => {
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const count = db.$client.prepare("SELECT count(*) FROM applications")
      .pluck()
      .get();
    return Promise.resolve(count);
  });
  const reopened = await initializeDatabase(path, (db) => {
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    return Promise.resolve(db.$client.open);
  });

  // Assert
  expect(tableCount).toBe(0);
  expect(reopened).toBe(true);
});

test("initializeDatabase closes the database and releases the startup lock when initialization fails", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(
    join(tmpdir(), "initialize-db-fail-"),
  );
  const path = join(dir.path, "control.db");
  const clients: SqliteDatabase.Database[] = [];

  // Act
  const error = await initializeDatabase(path, (db) => {
    clients.push(db.$client);
    return Promise.reject(new Error("bootstrap failed"));
  }).catch((cause: unknown) => cause);
  const reopened = await initializeDatabase(path, (db) => {
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    return Promise.resolve(db.$client.open);
  });

  // Assert
  expect(error).toEqual(new Error("bootstrap failed"));
  expect(clients).toHaveLength(1);
  expect(clients[0]?.open).toBe(false);
  expect(reopened).toBe(true);
});
