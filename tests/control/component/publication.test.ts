import { mkdtempSync, rmSync } from "node:fs";
import {
  chmod,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as v from "valibot";
import { randomUUIDv7 } from "node:crypto";
import { operationKey } from "../../../packages/contracts/application.ts";
import { expect, test as base } from "vitest";
import { createApplicationRepository } from "../../../apps/control/src/composition.ts";
import { SqliteDeploymentRepository } from "../../../apps/control/src/deployments/infra/repo/sqlite.ts";
import { FileRouteStorage } from "../../../apps/control/src/deployments/infra/storage/route-files.ts";
import { PublicationService } from "../../../apps/control/src/deployments/service/publication-service.ts";
import { SqliteUnitOfWork } from "../../../apps/control/src/shared/infra/persistence/unit-of-work.ts";
import type { Confirmation } from "../../../apps/control/src/deployments/domain/deployment.ts";
import type { UnitOfWork } from "../../../apps/control/src/shared/service/unit-of-work.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";

const { entries } = routeManifest;

function release(id: string) {
  return {
    applicationId: v.parse(entries.applicationId, "app_demo"),
    hostname: v.parse(entries.hostname, "demo.apps.example.com"),
    applicationRevision: v.parse(entries.revision, 1),
    releaseId: v.parse(entries.releaseId, id),
    artifactHash: v.parse(entries.artifactHash, "a".repeat(64)),
    compatibilityDate: id === "rel_a" ? "2026-12-01" : "2026-12-02",
    compatibilityFlags: [],
  };
}

function newKey() {
  return v.parse(operationKey, randomUUIDv7());
}

function setup() {
  const root = mkdtempSync(join(tmpdir(), "publication-"));
  const directory = join(root, "routes");
  const db = openDatabase(":memory:");
  db.$client.exec(`
    INSERT INTO applications (id, name) VALUES ('app_demo', 'demo');
    INSERT INTO artifacts VALUES ('${"a".repeat(64)}', 1, 0);
  `);
  const insert = db.$client.prepare(
    "INSERT INTO releases (id, application_id, artifact_hash, compatibility_date, compatibility_flags, validation_status, created_at) VALUES (?, 'app_demo', ?, ?, '[]', 'validated', 0)",
  );
  insert.run("rel_a", "a".repeat(64), "2026-12-01");
  insert.run("rel_b", "a".repeat(64), "2026-12-02");

  const file = join(directory, "demo.apps.example.com.json");
  const applications = createApplicationRepository(db);
  const service = (
    confirmation: Confirmation = { kind: "confirmed" },
    unitOfWork: UnitOfWork = new SqliteUnitOfWork(db),
  ) =>
    new PublicationService({
      unitOfWork,
      deployments: new SqliteDeploymentRepository(db),
      routes: new FileRouteStorage(directory),
      confirmer: { confirm: () => Promise.resolve(confirmation) },
      applications,
    });

  return {
    db,
    directory,
    file,
    service,
    publication: service(),
    deploy: (id: string, publication = service()) => {
      const request = release(id);
      const key = v.parse(operationKey, randomUUIDv7());
      publication.begin({
        key,
        applicationId: request.applicationId,
        request: {
          kind: "deploy",
          artifactHash: request.artifactHash,
          compatibilityDate: request.compatibilityDate,
        },
      });
      return publication.publish(key, request);
    },
    manifest: async () => JSON.parse(await readFile(file, "utf8")),
    application: () =>
      db.$client.prepare(
        "SELECT active_release_id AS release, revision FROM applications",
      ).get(),
    deployments: () =>
      db.$client.prepare("SELECT status, error FROM deployments").all(),
    revisions: () =>
      db.$client.prepare("SELECT revision FROM deployments ORDER BY revision")
        .pluck().all(),
    [Symbol.dispose]() {
      db.$client.close();
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const test = base.extend<{ cloud: ReturnType<typeof setup> }>({
  cloud: async ({ task: _task }, use) => {
    await using cloud = setup();
    await use(cloud);
  },
});

test("publish writes a complete readable manifest and nothing else", async ({ cloud }) => {
  // Arrange
  const id = "rel_a";

  // Act
  await cloud.deploy(id);

  // Assert
  expect(v.parse(routeManifest, await cloud.manifest())).toMatchObject({
    releaseId: "rel_a",
    revision: 2,
  });
  expect((await stat(cloud.file)).mode & 0o777).toBe(0o644);
  expect(await readdir(cloud.directory)).toEqual([
    "demo.apps.example.com.json",
  ]);
});

test("publishing a pending release again keeps its revision", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a", cloud.service({ kind: "unconfirmed" }));
  await chmod(cloud.file, 0o600);
  await writeFile(cloud.file, "damaged");

  // Act
  await cloud.deploy("rel_a");

  // Assert
  expect(await cloud.manifest()).toMatchObject({ revision: 2 });
  expect(cloud.revisions()).toEqual([2]);
});

test("returning to an earlier release takes a newer revision", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a");
  await cloud.deploy("rel_b");

  // Act
  await cloud.deploy("rel_a");

  // Assert
  expect(await cloud.manifest()).toMatchObject({
    releaseId: "rel_a",
    revision: 4,
  });
});

test("a deployment overtaken while being prepared is refused", async ({ cloud }) => {
  // Arrange
  const request = release("rel_a");
  const key = newKey();
  cloud.publication.begin({
    key,
    applicationId: request.applicationId,
    request: {
      kind: "deploy",
      artifactHash: request.artifactHash,
      compatibilityDate: request.compatibilityDate,
    },
  });
  await cloud.deploy("rel_b");

  // Act
  const result = await cloud.publication.publish(key, request);

  // Assert
  expect(result).toEqual({ kind: "superseded" });
  expect(await cloud.manifest()).toMatchObject({ releaseId: "rel_b" });
});

test("a pending publication blocks another release", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a", cloud.service({ kind: "unconfirmed" }));

  // Act
  const result = await cloud.deploy("rel_b");

  // Assert
  expect(result).toEqual({ kind: "blocked" });
  expect(await cloud.manifest()).toMatchObject({ releaseId: "rel_a" });
});

test("a retried operation does not bring back a replaced release", async ({ cloud }) => {
  // Arrange
  const request = release("rel_a");
  const key = newKey();
  const operation = {
    key,
    applicationId: request.applicationId,
    request: {
      kind: "deploy",
      artifactHash: request.artifactHash,
      compatibilityDate: request.compatibilityDate,
    },
  } as const;
  cloud.publication.begin(operation);
  await cloud.publication.publish(key, request);
  await cloud.deploy("rel_b");

  // Act
  cloud.publication.begin(operation);
  const result = await cloud.publication.publish(key, request);

  // Assert
  expect(result).toMatchObject({ kind: "applied", changed: false });
  expect(await cloud.manifest()).toMatchObject({ releaseId: "rel_b" });
  expect(cloud.revisions()).toEqual([2, 3]);
});

test("a key cannot be reused for another request", ({ cloud }) => {
  // Arrange
  const key = newKey();
  const { applicationId, artifactHash } = release("rel_a");
  cloud.publication.begin({
    key,
    applicationId,
    request: { kind: "reconcile" },
  });

  // Act
  const result = cloud.publication.begin({
    key,
    applicationId,
    request: {
      kind: "deploy",
      artifactHash,
      compatibilityDate: "2026-12-01",
    },
  });

  // Assert
  expect(result).toEqual({ kind: "key_reused" });
});

test("a failed write keeps the intent for the retry", async ({ cloud }) => {
  // Arrange
  await writeFile(cloud.directory, "not a directory");
  await expect(cloud.deploy("rel_a")).rejects.toThrow(
    "EEXIST",
  );
  rmSync(cloud.directory);

  // Act
  await cloud.deploy("rel_a");

  // Assert
  expect(cloud.revisions()).toEqual([2]);
  expect(await cloud.manifest()).toMatchObject({ revision: 2 });
});

test.for(
  [
    {
      confirmation: { kind: "confirmed" },
      stored: { status: "applied", error: null },
      application: { release: "rel_a", revision: 2 },
    },
    {
      confirmation: { kind: "unconfirmed", detail: "no answer" },
      stored: { status: "pending", error: "no answer" },
      application: { release: null, revision: 0 },
    },
    {
      confirmation: { kind: "unhealthy", detail: "HTTP 500" },
      stored: { status: "failed", error: "HTTP 500" },
      application: { release: null, revision: 0 },
    },
  ] as const,
)(
  "a $confirmation.kind publication is stored as $stored.status",
  async ({ confirmation, stored, application }, { cloud }) => {
    // Arrange
    const publication = cloud.service(confirmation);

    // Act
    await cloud.deploy("rel_a", publication);

    // Assert
    expect(cloud.deployments()).toEqual([stored]);
    expect(cloud.application()).toEqual(application);
  },
);

test("an applied release is not published again", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a");
  await writeFile(cloud.file, "damaged");

  // Act
  const result = await cloud.deploy("rel_a");

  // Assert
  expect(result).toMatchObject({ kind: "applied", changed: false });
  expect(await readFile(cloud.file, "utf8")).toBe("damaged");
});

test("reconcile restores the route of an applied release", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a");
  await rm(cloud.file);

  // Act
  await cloud.publication.reconcile(newKey(), release("rel_a").applicationId);

  // Assert
  expect(await cloud.manifest()).toMatchObject({ releaseId: "rel_a" });
  expect(cloud.revisions()).toEqual([2]);
});

test("an unconfirmed reconcile does not take back an applied release", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a");

  // Act
  const result = await cloud.service({ kind: "unconfirmed" })
    .reconcile(newKey(), release("rel_a").applicationId);

  // Assert
  expect(result).toMatchObject({ kind: "pending" });
  expect(cloud.deployments()).toEqual([{ status: "applied", error: null }]);
});

test("recovery applies a publication that was left pending", async ({ cloud }) => {
  // Arrange
  await cloud.deploy("rel_a", cloud.service({ kind: "unconfirmed" }));

  // Act
  await cloud.publication.recover();

  // Assert
  expect(cloud.application()).toEqual({ release: "rel_a", revision: 2 });
});

test("a late confirmation of an older release does not win", async ({ cloud }) => {
  // Arrange
  let answer: (value: Confirmation) => void = () => {};
  const slow = new PublicationService({
    unitOfWork: new SqliteUnitOfWork(cloud.db),
    deployments: new SqliteDeploymentRepository(cloud.db),
    routes: new FileRouteStorage(cloud.directory),
    confirmer: {
      confirm: () => new Promise((resolve) => answer = resolve),
    },
    applications: createApplicationRepository(cloud.db),
  });
  const older = cloud.deploy("rel_a", slow);
  // Reconcile resolves the slow publication, so the next release may follow.
  await cloud.publication.reconcile(newKey(), release("rel_a").applicationId);
  await cloud.deploy("rel_b");

  // Act
  answer({ kind: "confirmed" });
  await older;

  // Assert
  expect(cloud.application()).toEqual({ release: "rel_b", revision: 3 });
});

test("recovery reports a Gateway that does not answer", async ({ cloud }) => {
  // Arrange
  const offline = cloud.service({ kind: "unconfirmed", unreachable: true });
  await cloud.deploy("rel_a", offline);

  // Act
  const result = await offline.recover();

  // Assert
  expect(result).toEqual({ gatewayUnreachable: true });
});
