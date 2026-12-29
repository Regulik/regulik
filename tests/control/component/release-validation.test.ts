import * as v from "valibot";
import { expect, test as base } from "vitest";
import { ReleaseService } from "../../../apps/control/src/releases/service/release-service.ts";
import { SqliteReleaseRepository } from "../../../apps/control/src/releases/infra/repo/sqlite.ts";
import type { ValidationOutcome } from "../../../apps/control/src/releases/domain/release.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";

const { entries } = routeManifest;
const identity = {
  applicationId: v.parse(entries.applicationId, "app_demo"),
  artifactHash: v.parse(entries.artifactHash, "a".repeat(64)),
  compatibilityDate: "2026-12-01",
  compatibilityFlags: [],
};
const target = {
  hostname: v.parse(entries.hostname, "demo.apps.example.com"),
  revision: 0,
};

function setup() {
  const db = openDatabase(":memory:");
  db.$client.exec(
    "INSERT INTO applications (id, name) VALUES ('app_demo', 'demo')",
  );
  db.$client.prepare("INSERT INTO artifacts VALUES (?, 1, 0)")
    .run(identity.artifactHash);

  const probes: string[] = [];
  const service = (outcome: ValidationOutcome) =>
    new ReleaseService(new SqliteReleaseRepository(db), {
      validate(candidate) {
        probes.push(candidate.releaseId);
        return Promise.resolve(outcome);
      },
    });
  const stored = () =>
    db.$client.prepare(
      "SELECT validation_status AS status, validation_error AS error FROM releases",
    ).all();

  const details = () =>
    db.$client.prepare("SELECT validation_detail FROM releases").pluck().all();

  return {
    details,
    service,
    probes,
    stored,
    [Symbol.dispose]() {
      db.$client.close();
    },
  };
}

const test = base.extend<{ releases: ReturnType<typeof setup> }>({
  releases: async ({ task: _task }, use) => {
    await using releases = setup();
    await use(releases);
  },
});

test.for(
  [
    { outcome: { kind: "passed" }, status: "validated", error: null },
    {
      outcome: { kind: "rejected", reason: "health_check_failed" },
      status: "failed",
      error: "health_check_failed",
    },
    { outcome: { kind: "unavailable" }, status: "uploaded", error: null },
  ] as const,
)(
  "a $outcome.kind validation leaves the release $status",
  async ({ outcome, status, error }, { releases }) => {
    // Arrange
    const service = releases.service(outcome);

    // Act
    const result = await service.validate(identity, target);

    // Assert
    expect(result).toMatchObject(outcome);
    expect(releases.stored()).toEqual([{ status, error }]);
  },
);

test("a validated release is not probed again", async ({ releases }) => {
  // Arrange
  await releases.service({ kind: "passed" }).validate(identity, target);

  // Act
  const result = await releases.service({ kind: "unavailable" })
    .validate(identity, target);

  // Assert
  expect(result).toMatchObject({ kind: "passed" });
  expect(releases.probes).toHaveLength(1);
});

test("a failed release is revalidated without creating another", async ({ releases }) => {
  // Arrange
  await releases.service({ kind: "rejected", reason: "health_check_timeout" })
    .validate(identity, target);

  // Act
  await releases.service({ kind: "passed" }).validate(identity, target);

  // Assert
  expect(new Set(releases.probes).size).toBe(1);
  expect(releases.stored()).toEqual([{ status: "validated", error: null }]);
});

test("a rejected release keeps the reason it failed", async ({ releases }) => {
  // Arrange
  const service = releases.service({
    kind: "rejected",
    reason: "health_check_failed",
    detail: "Error: boom",
  });

  // Act
  await service.validate(identity, target);

  // Assert
  expect(releases.details()).toEqual(["Error: boom"]);
});
