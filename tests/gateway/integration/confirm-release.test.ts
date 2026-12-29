import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect } from "vitest";
import { it } from "../support/fixtures/integration.ts";

it.for([
  { behaviour: "throws", health: "throw new Error('boom')" },
  { behaviour: "raises a TypeError", health: "return null.response" },
  { behaviour: "never responds", health: "await new Promise(() => {})" },
])(
  "confirmation blames a published release whose health check $behaviour",
  async ({ health }, { gateway }) => {
    // Arrange
    const route = await gateway.candidate("one", "v1", health);
    await gateway.publish(route);

    // Act
    const reply = await gateway.confirm(route);

    // Assert
    expect(reply.status).toBe(422);
    expect(JSON.parse(reply.text).code).toBe("HEALTH_CHECK_FAILED");
  },
);

async function removeArtifact(directory: string, hash: string) {
  const file = join(directory, "sha256", hash + ".js");
  const source = await readFile(file, "utf8");
  await rm(file);

  return () => writeFile(file, source);
}

it("a release with an unreadable artifact gets no verdict", async ({ gateway, directories, route }) => {
  // Arrange
  await gateway.publish(route);
  await removeArtifact(directories.artifacts, route.artifactHash);
  await gateway.confirm(route);

  // Act
  const reply = await gateway.confirm(route);

  // Assert
  expect(reply.status).toBe(503);
  expect(JSON.parse(reply.text).code).toBe("RELEASE_UNAVAILABLE");
});

it("a release recovers without a restart once its artifact is back", async ({ gateway, directories, route }) => {
  // Arrange
  await gateway.publish(route);
  const restore = await removeArtifact(
    directories.artifacts,
    route.artifactHash,
  );
  await gateway.confirm(route);
  await restore();

  // Act
  const confirmed = await gateway.confirm(route);
  const served = await gateway.send(route.hostname);

  // Assert
  expect(confirmed.status).toBe(200);
  expect(served.text).toBe("v1");
});

it("a request with a body succeeds on the next attempt after recovery", async ({ gateway, directories, route }) => {
  // Arrange
  await gateway.publish(route);
  const restore = await removeArtifact(
    directories.artifacts,
    route.artifactHash,
  );
  await gateway.send(route.hostname);
  await restore();

  // Act
  const first = await gateway.send(route.hostname, "/echo", undefined, "data");
  const second = await gateway.send(route.hostname, "/echo", undefined, "data");

  // Assert
  expect([first.status, second.status]).toEqual([503, 201]);
});
