import { unlink, writeFile } from "node:fs/promises";
import { appRequest, component as it } from "../support/fixtures/component.ts";
import { expectGatewayError } from "../support/expect-gateway-error.ts";
import { expect } from "vitest";
import { manifest } from "../../support/fixtures/route-manifest.ts";
import gateway from "../../../apps/gateway/src/main.ts";

it("returns 404 without a Host header", async ({ env }) => {
  // Arrange
  const request = new Request("https://example.org");

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 404, "APPLICATION_NOT_FOUND");
});

it("returns 404 for an unpublished application", async ({ env, files, request }) => {
  // Arrange
  await unlink(files.routePath);

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 404, "APPLICATION_NOT_FOUND");
});

it("returns 503 when route storage is unavailable", async ({ env, request }) => {
  // Arrange
  env.routes = {
    fetch: () => Promise.resolve(new Response(null, { status: 500 })),
  };

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 503, "ROUTE_UNAVAILABLE");
});

it("returns 503 for invalid JSON", async ({ env, files, request }) => {
  // Arrange
  await writeFile(files.routePath, "{");

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 503, "INVALID_MANIFEST");
});

it("rejects a published route for a different hostname", async ({ env, files, request }) => {
  // Arrange
  await writeFile(
    files.routePath,
    JSON.stringify(manifest({ hostname: "other.example.com" })),
  );

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 503, "HOSTNAME_MISMATCH");
});

it("forwards the method, URL and body", async ({ env, route }) => {
  // Arrange
  const request = appRequest(route, { method: "PATCH", body: "payload" });

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  expect(await response.json()).toMatchObject({
    method: "PATCH",
    url: request.url,
    body: "payload",
  });
});

it("removes platform headers and preserves client headers", async ({ env, route }) => {
  // Arrange
  const request = appRequest(route, {
    headers: {
      "X-Platform-Token": "a",
      "X-Regulik-Secret": "b",
      Forwarded: "c",
      "X-Client": "app",
    },
  });

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  const { headers } = await response.json();
  expect(headers["x-client"]).toBe("app");
  expect(headers).not.toHaveProperty("x-platform-token");
  expect(headers).not.toHaveProperty("x-regulik-secret");
  expect(headers).not.toHaveProperty("forwarded");
});

it("preserves application errors and retry instructions", async ({ env, request }) => {
  // Arrange
  const busy = new Request(new URL("/busy", request.url), {
    headers: request.headers,
  });

  // Act
  const response = await gateway.fetch(busy, env);

  // Assert
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("10");
  expect(await response.text()).toBe("busy");
});

it("returns 503 when the published artifact is corrupt", async ({ env, files, request }) => {
  // Arrange
  await writeFile(files.artifactPath, "wrong digest");

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 503, "RELEASE_UNAVAILABLE");
});

it("returns 503 when the route service rejects the request", async ({ env, request }) => {
  // Arrange
  env.routes = { fetch: () => Promise.reject(new Error("disk offline")) };

  // Act
  const response = await gateway.fetch(request, env);

  // Assert
  await expectGatewayError(response, 503, "ROUTE_UNAVAILABLE");
});
