import { manifest } from "../support/fixtures/route-manifest.ts";
import { component as it } from "../support/fixtures/component.ts";
import { expect } from "vitest";
import { workerLoader } from "../support/fakes/worker-loader.ts";
import { probe } from "../../apps/gateway/src/validate-release/index.ts";

it("accepts a 204 from the candidate health endpoint", async ({ env }) => {
  // Arrange
  const candidate = manifest({ hostname: "health.apps.example.com" });

  // Act
  const result = await probe(env, candidate, "validate");

  // Assert
  expect(result).toBe("healthy");
});

it.for(["validate", "confirm"] as const)(
  "%s rejects a redirect from the health endpoint",
  async (operation, { env, route }) => {
    // Arrange
    let healthRequest: Request | undefined;
    env.loader = workerLoader(() => (request) => {
      healthRequest = request;
      return Response.redirect(new URL("/", request.url));
    });

    // Act
    const result = await probe(env, route, operation);

    // Assert
    expect(healthRequest?.url).toBe(
      "https://" + route.hostname + "/_platform/health",
    );
    expect(healthRequest?.redirect).toBe("manual");
    expect(result).toBe("unhealthy");
  },
);

it("ignores a successful response after the deadline", async ({ env, route, clock }) => {
  // Arrange
  env.loader = workerLoader(() => () => {
    clock.expire();
    return new Response("ok");
  });

  // Act
  const result = await probe(env, route, "validate");

  // Assert
  expect(result).toBe("timeout");
});

it("reports a worker failure before the deadline", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => () => {
    throw new Error("worker failed");
  });

  // Act
  const result = await probe(env, route, "validate");

  // Assert
  expect(result).toBe("unavailable");
});

it("validates candidates in fresh instances", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => {
    let checked = false;
    return () => {
      const status = checked ? 500 : 200;
      checked = true;
      return new Response(null, { status });
    };
  });
  await probe(env, route, "validate");

  // Act
  const result = await probe(env, route, "validate");

  // Assert
  expect(result).toBe("healthy");
});
