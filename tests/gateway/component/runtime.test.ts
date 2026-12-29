import { unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { component as it } from "../support/fixtures/component.ts";
import { createHash } from "node:crypto";
import { expect } from "vitest";
import { ArtifactStore } from "../../../apps/gateway/src/shared/infra/workerd/artifact-store.ts";
import { ReleaseWorkers } from "../../../apps/gateway/src/shared/infra/workerd/release-workers.ts";
import type {
  Bindings,
  WorkerLoader,
} from "../../../apps/gateway/src/shared/infra/workerd/bindings.ts";
import { bundle, manifest } from "../../support/fixtures/route-manifest.ts";

it("rejects an oversized bundle", async ({ env, files, route }) => {
  // Arrange
  await writeFile(files.artifactPath, new Uint8Array(1_000_001));

  // Act
  const result = await new ArtifactStore(env.artifacts).load(route);

  // Assert
  expect(result.kind).toBe("artifact-too-large");
});

it("rejects a bundle with a different digest", async ({ env, files, route }) => {
  // Arrange
  await writeFile(files.artifactPath, "wrong content");

  // Act
  const result = await new ArtifactStore(env.artifacts).load(route);

  // Assert
  expect(result.kind).toBe("invalid-artifact");
});

it("loads the verified ESM with outbound access disabled", async ({ env, route }) => {
  // Arrange — The artifact store contains the bundle referenced by the route.

  // Act
  const result = await new ArtifactStore(env.artifacts).load(route);

  // Assert
  if (result.kind !== "ready") throw new Error(result.kind);
  const { source } = result;
  expect(source.modules[source.mainModule]).toBe(bundle);
  expect(source.globalOutbound).toBeNull();
  expect(source.compatibilityDate).toBe(route.compatibilityDate);
});

it("rejects a missing artifact", async ({ env, files, route }) => {
  // Arrange
  await unlink(files.artifactPath);

  // Act
  const result = await new ArtifactStore(env.artifacts).load(route);

  // Assert
  expect(result.kind).toBe("artifact-unavailable");
});

it("serves cached code when storage becomes unavailable", async ({ env, files, route, request }) => {
  // Arrange
  await ReleaseWorkers.fromBindings(env).active(route).fetch(request);
  await unlink(files.artifactPath);

  // Act
  const response = await ReleaseWorkers.fromBindings(env).active(route).fetch(
    request,
  );

  // Assert
  expect(await response.json()).toMatchObject({ url: request.url });
});

it.for([{ applicationId: "other" }, { releaseId: "other" }, {
  compatibilityDate: "2026-12-02",
}])("isolates worker state for %j", async (patch, { env, route, request }) => {
  // Arrange
  const counter = new Request(new URL("/count", request.url));
  await ReleaseWorkers.fromBindings(env).active(route).fetch(counter);
  const next = manifest(patch);

  // Act
  const response = await ReleaseWorkers.fromBindings(env).active(next).fetch(
    counter,
  );

  // Assert
  expect(await response.json()).toBe(1);
});

it("rejects invalid UTF-8 even when the digest matches", async ({ env, files }) => {
  // Arrange
  const bytes = new Uint8Array([255]);

  const route = manifest({
    artifactHash: createHash("sha256").update(bytes).digest("hex"),
  });

  await writeFile(
    join(dirname(files.artifactPath), route.artifactHash + ".js"),
    bytes,
  );

  // Act
  const result = await new ArtifactStore(env.artifacts).load(route);

  // Assert
  expect(result.kind).toBe("invalid-artifact");
});

it("reports a broken artifact stream as unavailable", async ({ route }) => {
  // Arrange
  const stream = new ReadableStream({
    start(controller) {
      controller.error(new Error("read failed"));
    },
  });
  const artifacts = { fetch: () => Promise.resolve(new Response(stream)) };

  // Act
  const result = await new ArtifactStore(artifacts).load(route);

  // Assert
  expect(result.kind).toBe("artifact-unavailable");
});

function loaderFailingOnGenerationZero(keys: string[]): WorkerLoader {
  return {
    get(key) {
      keys.push(key);
      return {
        getEntrypoint: () => ({
          fetch: () =>
            key.endsWith("#0")
              ? Promise.reject(new Error("regulik-load-failure:unavailable"))
              : Promise.resolve(new Response("ok")),
        }),
      };
    },
    load() {
      throw new Error("unexpected load");
    },
  };
}

function barrierArtifactStore(
  artifacts: Bindings["artifacts"],
  parties: number,
): ArtifactStore {
  const store = new ArtifactStore(artifacts);
  const load = store.load.bind(store);
  let arrived = 0;
  let open!: () => void;
  const gate = new Promise<void>((resolve) => {
    open = resolve;
  });

  store.load = async (route) => {
    arrived += 1;
    if (arrived === parties) open();
    await gate;
    return load(route);
  };

  return store;
}

it("advances the worker generation after a load failure", async ({ env }) => {
  // Arrange
  const route = manifest({ releaseId: "rel_generation_recovery" });
  const keys: string[] = [];
  const workers = new ReleaseWorkers(
    loaderFailingOnGenerationZero(keys),
    new ArtifactStore(env.artifacts),
  );

  // Act
  const response = await workers.active(route).fetch(
    new Request("https://app"),
  );

  // Assert
  expect(await response.text()).toBe("ok");
  expect(keys.map((key) => key.slice(-2))).toEqual(["#0", "#1"]);
});

it("does not advance the generation twice when two requests fail together", async ({ env }) => {
  // Arrange
  const route = manifest({ releaseId: "rel_concurrent_recovery" });
  const keys: string[] = [];
  const workers = new ReleaseWorkers(
    loaderFailingOnGenerationZero(keys),
    barrierArtifactStore(env.artifacts, 2),
  );
  const active = workers.active(route);

  // Act
  const responses = await Promise.all([
    active.fetch(new Request("https://app")),
    active.fetch(new Request("https://app")),
  ]);

  // Assert
  expect(await Promise.all(responses.map((r) => r.text()))).toEqual([
    "ok",
    "ok",
  ]);
  expect(keys.map((key) => key.slice(-2))).toEqual(["#0", "#0", "#1", "#1"]);
});
