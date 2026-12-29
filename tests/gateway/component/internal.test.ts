import { unlink, writeFile } from "node:fs/promises";
import { component as it } from "../support/fixtures/component.ts";
import { expectGatewayError } from "../support/expect-gateway-error.ts";
import { expect } from "vitest";
import { workerLoader } from "../support/fakes/worker-loader.ts";
import { manifest } from "../../support/fixtures/route-manifest.ts";
import internal from "../../../apps/gateway/src/internal.ts";

it("reports internal health", async ({ env }) => {
  // Arrange
  const path = "/_internal/health";

  // Act
  const response = await internal.request(path, {}, env);

  // Assert
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("OK");
});

it("rejects malformed JSON", async ({ env }) => {
  // Arrange
  const body = "{";

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 400, "INVALID_REQUEST");
});

it("rejects a manifest with unknown fields", async ({ env, route }) => {
  // Arrange
  const body = JSON.stringify({ ...route, secret: "x" });

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 400, "INVALID_ROUTE_INPUT");
});

it("returns conflict for a stale publication", async ({ env }) => {
  // Arrange
  const body = JSON.stringify(manifest({ revision: 2 }));

  // Act
  const response = await internal.request("/_internal/confirm", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 409, "PUBLICATION_CONFLICT");
});

it("confirms a healthy published release", async ({ env, route }) => {
  // Arrange
  const body = JSON.stringify(route);

  // Act
  const response = await internal.request("/_internal/confirm", {
    method: "POST",
    body,
  }, env);

  // Assert
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    applicationId: "app_1",
    releaseId: "rel_1",
    revision: 1,
  });
});

it("returns 422 when the candidate is unhealthy", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => () => new Response(null, { status: 500 }));
  const body = JSON.stringify(route);

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({
    code: "HEALTH_CHECK_FAILED",
    detail: "HTTP 500",
  });
});

it("returns 504 when the worker aborts on timeout", async ({ env, route, clock }) => {
  // Arrange
  env.loader = workerLoader(() => (request) => {
    clock.expire();
    request.signal.throwIfAborted();
    return new Response("ok");
  });
  const body = JSON.stringify(route);

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 504, "HEALTH_CHECK_TIMEOUT");
});

it("returns 503 without exposing loader errors", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => {
    throw new Error("private loader error");
  });
  const body = JSON.stringify(route);

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 503, "RELEASE_UNAVAILABLE");
});

it.for(
  [
    {
      operation: "validate",
      content: "wrong digest",
      status: 422,
      code: "INVALID_ARTIFACT",
    },
    {
      operation: "validate",
      content: "oversized",
      status: 422,
      code: "ARTIFACT_TOO_LARGE",
    },
    {
      operation: "validate",
      content: "missing",
      status: 503,
      code: "ARTIFACT_UNAVAILABLE",
    },
    {
      operation: "confirm",
      content: "wrong digest",
      status: 503,
      code: "RELEASE_UNAVAILABLE",
    },
  ] as const,
)(
  "returns $status for $content on $operation",
  async ({ operation, content, status, code }, { env, files, route }) => {
    // Arrange
    if (content === "missing") await unlink(files.artifactPath);
    else {
      await writeFile(
        files.artifactPath,
        content === "oversized" ? "x".repeat(1_000_001) : content,
      );
    }

    // Act
    const response = await internal.request("/_internal/" + operation, {
      method: "POST",
      body: JSON.stringify(route),
    }, env);

    // Assert
    await expectGatewayError(response, status, code);
  },
);

it("returns 503 for a corrupt publication during confirmation", async ({ env, files, route }) => {
  // Arrange
  await writeFile(files.routePath, "{}");

  // Act
  const response = await internal.request("/_internal/confirm", {
    method: "POST",
    body: JSON.stringify(route),
  }, env);

  // Assert
  await expectGatewayError(response, 503, "INVALID_MANIFEST");
});

it("reports invalid candidate syntax as a validation failure", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => {
    throw new SyntaxError("unexpected token");
  });
  const body = JSON.stringify(route);

  // Act
  const response = await internal.request("/_internal/validate", {
    method: "POST",
    body,
  }, env);

  // Assert
  await expectGatewayError(response, 422, "INVALID_ARTIFACT");
});

it("reports a hostname mismatch during confirmation", async ({ env, files, route }) => {
  // Arrange
  await writeFile(
    files.routePath,
    JSON.stringify({ ...route, hostname: "private.example.org" }),
  );

  // Act
  const response = await internal.request("/_internal/confirm", {
    method: "POST",
    body: JSON.stringify(route),
  }, env);

  // Assert
  await expectGatewayError(response, 503, "HOSTNAME_MISMATCH");
});

it("uses the error contract for unknown internal endpoints", async ({ env }) => {
  // Arrange
  const path = "/_internal/missing";

  // Act
  const response = await internal.request(path, {}, env);

  // Assert
  await expectGatewayError(response, 404, "ENDPOINT_NOT_FOUND");
});

it.for(["validate", "confirm"])(
  "%s rejects an oversized manifest body",
  async (operation, { env, route }) => {
    // Arrange
    const body = JSON.stringify(route).padEnd(16 * 1024 + 1);

    // Act
    const response = await internal.request("/_internal/" + operation, {
      method: "POST",
      body,
    }, env);

    // Assert
    await expectGatewayError(response, 413, "PAYLOAD_TOO_LARGE");
  },
);
