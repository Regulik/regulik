import { manifest } from "../../support/fixtures/route-manifest.ts";
import { component as it } from "../support/fixtures/component.ts";
import { expect } from "vitest";
import { workerLoader } from "../support/fakes/worker-loader.ts";
import { WorkerReleaseProbe } from "../../../apps/gateway/src/releases/infra/workerd/probe.ts";

it("accepts a 204 from the candidate health endpoint", async ({ env }) => {
  // Arrange
  const candidate = manifest({ hostname: "health.apps.example.com" });

  // Act
  const result = await WorkerReleaseProbe.fromBindings(env).candidate(
    candidate,
  );

  // Assert
  expect(result).toBe("healthy");
});

it.for(["candidate", "active"] as const)(
  "%s probe rejects a redirect from the health endpoint",
  async (target, { env, route }) => {
    // Arrange
    let healthRequest: Request | undefined;
    env.loader = workerLoader(() => (request) => {
      healthRequest = request;
      return Response.redirect(new URL("/", request.url));
    });

    // Act
    const result = await WorkerReleaseProbe.fromBindings(env)[target](route);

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
  const result = await WorkerReleaseProbe.fromBindings(env).candidate(route);

  // Assert
  expect(result).toBe("timeout");
});

it("reports a worker failure before the deadline", async ({ env, route }) => {
  // Arrange
  env.loader = workerLoader(() => () => {
    throw new Error("worker failed");
  });

  // Act
  const result = await WorkerReleaseProbe.fromBindings(env).candidate(route);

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
  await WorkerReleaseProbe.fromBindings(env).candidate(route);

  // Act
  const result = await WorkerReleaseProbe.fromBindings(env).candidate(route);

  // Assert
  expect(result).toBe("healthy");
});
