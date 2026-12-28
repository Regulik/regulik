import { unlink } from "node:fs/promises";
import { component as it } from "../support/fixtures/component.ts";
import { expect } from "vitest";
import { manifest } from "../../support/fixtures/route-manifest.ts";
import { matchesPublished } from "../../../apps/gateway/src/releases/service/publication.ts";
import { RouteStore } from "../../../apps/gateway/src/shared/infra/workerd/route-store.ts";

it("recognizes the current publication", async ({ env, route }) => {
  // Arrange — The environment starts with the fixture route published.

  // Act
  const result = await matchesPublished(new RouteStore(env.routes), route);

  // Assert
  expect(result).toBe("match");
});

it("rejects an unpublished application", async ({ env, files, route }) => {
  // Arrange
  await unlink(files.routePath);

  // Act
  const result = await matchesPublished(new RouteStore(env.routes), route);

  // Assert
  expect(result).toBe("conflict");
});

it("rejects an unexpected revision", async ({ env }) => {
  // Arrange
  const route = manifest({ revision: 2 });

  // Act
  const result = await matchesPublished(new RouteStore(env.routes), route);

  // Assert
  expect(result).toBe("conflict");
});

it("rejects an unexpected releaseId", async ({ env }) => {
  // Arrange
  const route = manifest({ releaseId: "rel_2" });

  // Act
  const result = await matchesPublished(new RouteStore(env.routes), route);

  // Assert
  expect(result).toBe("conflict");
});

it("rejects an unexpected applicationId", async ({ env }) => {
  // Arrange
  const route = manifest({ applicationId: "app_2" });

  // Act
  const result = await matchesPublished(new RouteStore(env.routes), route);

  // Assert
  expect(result).toBe("conflict");
});
