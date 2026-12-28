import * as v from "valibot";
import { expect } from "vitest";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { bundle, manifest } from "../../support/fixtures/route-manifest.ts";
import { it } from "../support/fixtures/integration.ts";

it("routes two applications in one runtime", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  const other = await gateway.candidate("two", "v2");
  await gateway.publish(other);

  // Act
  const replies = await Promise.all([
    gateway.send(route.hostname),
    gateway.send(other.hostname),
  ]);

  // Assert
  expect(replies.map((r) => r.text)).toEqual(["v1", "v2"]);
});

it("forwards the application request without platform headers", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  // Act
  const result = await gateway.send(
    "ONE.apps.example.com:80",
    "/echo?q=1",
    undefined,
    "payload",
  );

  // Assert
  expect(result.status).toBe(201);
  expect(JSON.parse(result.text)).toEqual([
    "v1",
    1,
    "POST",
    "/echo?q=1",
    "ok",
    null,
    "payload",
  ]);
});

it("exposes no platform bindings", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  // Act
  const result = await gateway.send(route.hostname, "/isolation");

  // Assert
  expect(result.text).toBe("[]");
});

it("blocks outbound requests to the internal listener", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  // Act
  const result = await gateway.send(route.hostname, "/outbound");

  // Assert
  expect(result.text).toBe("blocked");
});

it("validates a candidate before publication", async ({ gateway }) => {
  // Arrange
  const artifactHash = await gateway.storeBundle(bundle);
  const route = manifest({ artifactHash });

  // Act
  const result = await gateway.validate(route);

  // Assert
  expect(result.status).toBe(200);
});

it("keeps validation state out of the published worker", async ({ gateway, route }) => {
  // Arrange
  await gateway.validate(route);
  await gateway.publish(route);

  // Act
  const result = await gateway.send(route.hostname, "/echo");

  // Assert
  expect(JSON.parse(result.text)[1]).toBe(1);
});

it.for(["validate", "confirm"] as const)(
  "%s rejects a health redirect to a page that returns 200",
  async (operation, { gateway }) => {
    // Arrange
    const route = await gateway.candidate(
      "one",
      "OK",
      'return Response.redirect(new URL("/", req.url));',
    );

    if (operation === "confirm") await gateway.publish(route);

    // Act
    const result = await gateway[operation](route);

    // Assert
    expect(result.status).toBe(422);
    expect(JSON.parse(result.text).code).toBe("HEALTH_CHECK_FAILED");
  },
);

it("rejects an unhealthy candidate", async ({ gateway }) => {
  // Arrange
  const route = await gateway.candidate(
    "one",
    "bad",
    "return new Response(null,{status:500})",
  );

  // Act
  const result = await gateway.validate(route);

  // Assert
  expect(result.status).toBe(422);
});

it("preserves the active release after failed validation", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  const bad = await gateway.candidate(
    "one",
    "bad",
    "return new Response(null,{status:500})",
  );

  // Act
  await gateway.validate(bad);
  const result = await gateway.send(route.hostname);

  // Assert
  expect(result.text).toBe("v1");
});

it("rejects confirmation of a stale revision", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  // Act
  const result = await gateway.confirm({ ...route, revision: 2 });

  // Assert
  expect(result.status).toBe(409);
});

it("confirms the published identity", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);

  // Act
  const result = await gateway.confirm(route);

  // Assert
  expect(JSON.parse(result.text)).toEqual({
    applicationId: "app_one",
    releaseId: "rel_v1",
    revision: 1,
  });
});

it("switches releases without restarting", async ({ gateway, route }) => {
  // Arrange
  await gateway.publish(route);
  await gateway.send(route.hostname);

  const next = manifest({
    ...await gateway.candidate("one", "v2"),
    revision: 2,
  });

  // Act
  await gateway.publish(next);
  const result = await gateway.send(route.hostname);

  // Assert
  expect(result.text).toBe("v2");
});

it("returns 404 for an unknown host", async ({ gateway }) => {
  // Arrange
  const host = "missing.example.com";

  // Act
  const result = await gateway.send(host);

  // Assert
  expect(result.status).toBe(404);
});

it("keeps internal health off the public listener", async ({ gateway }) => {
  // Arrange
  const path = "/_internal/health";

  // Act
  const result = await gateway.send("localhost", path);

  // Assert
  expect(result.status).toBe(404);
});

it("rejects unexpected manifest fields", async ({ gateway, route }) => {
  // Arrange
  const invalidRoute = { ...route, secret: "x" };

  // Act
  const result = await gateway.validate(invalidRoute);

  // Assert
  expect(result.status).toBe(400);
});

it("returns 503 for malformed route JSON", async ({ gateway, route }) => {
  // Arrange
  await gateway.writeRoute(route.hostname, "{");

  // Act
  const result = await gateway.send(route.hostname);

  // Assert
  expect(result.status).toBe(503);
  expect(JSON.parse(result.text)).toEqual({
    code: "INVALID_MANIFEST",
    message: "The published route manifest is invalid.",
    statusCode: "SERVICE_UNAVAILABLE",
  });
});

it("returns 503 for a missing artifact", async ({ gateway, route }) => {
  // Arrange
  await gateway.writeRoute(
    route.hostname,
    JSON.stringify({ ...route, artifactHash: "0".repeat(64) }),
  );

  // Act
  const result = await gateway.send(route.hostname);

  // Assert
  expect(result.status).toBe(503);
});

it("times out a slow health check", async ({ gateway }) => {
  // Arrange
  const route = await gateway.candidate(
    "one",
    "slow",
    "await new Promise(resolve=>setTimeout(resolve,15000));return new Response('ok')",
  );

  // Act
  const result = await gateway.validate(route);

  // Assert
  expect(result.status).toBe(504);
  expect(JSON.parse(result.text).code).toBe("HEALTH_CHECK_TIMEOUT");
}, 8500);

it("rejects a candidate with invalid ESM syntax", async ({ gateway }) => {
  // Arrange
  const route = await gateway.candidate("broken", "v1", "return } }");

  // Act
  const response = await gateway.validate(route);

  // Assert
  expect(response.status).toBe(422);
});

it("serves a route with a 255-byte manifest filename", async ({ gateway, route }) => {
  // Arrange
  const hostname = v.parse(
    routeManifest.entries.hostname,
    ("a".repeat(63) + ".").repeat(3) + "b".repeat(58),
  );
  await gateway.publish({ ...route, hostname });

  // Act
  const result = await gateway.send(hostname);

  // Assert
  expect(result.status).toBe(200);
  expect(result.text).toBe("v1");
});

it.for(["app.123", "127.1", "app.xn--a"])(
  "rejects %s before constructing the health check URL",
  async (hostname, { gateway, route }) => {
    // Arrange
    const candidate = { ...route, hostname };

    // Act
    const result = await gateway.validate(candidate);

    // Assert
    expect(result.status).toBe(400);
    expect(JSON.parse(result.text).code).toBe("INVALID_ROUTE_INPUT");
  },
);

it.for(["123.apps.example.com", "xn--bcher-kva.example.com"])(
  "validates the canonical hostname %s",
  async (hostname, { gateway, route }) => {
    // Arrange
    const candidate = { ...route, hostname };

    // Act
    const result = await gateway.validate(candidate);

    // Assert
    expect(result.status).toBe(200);
  },
);
