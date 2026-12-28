import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import { ArtifactStore } from "./artifact-store.ts";
import type {
  Bindings,
  Fetcher,
  WorkerCode,
  WorkerLoader,
} from "./bindings.ts";

export class ReleaseWorkers {
  readonly #loader: WorkerLoader;
  readonly #artifacts: ArtifactStore;

  constructor(loader: WorkerLoader, artifacts: ArtifactStore) {
    this.#loader = loader;
    this.#artifacts = artifacts;
  }

  static fromBindings({ loader, artifacts }: Bindings): ReleaseWorkers {
    return new ReleaseWorkers(loader, new ArtifactStore(artifacts));
  }

  // A fresh instance that is never reused for traffic.
  fresh(source: WorkerCode): Fetcher {
    return this.#loader.load(source).getEntrypoint();
  }

  active(route: RouteManifest): Fetcher {
    const key = JSON.stringify([
      route.applicationId,
      route.releaseId,
      route.artifactHash,
      route.compatibilityDate,
      route.compatibilityFlags,
    ]);

    return this.#loader.get(key, async () => {
      const result = await this.#artifacts.load(route);

      // workerd requires a WorkerCode or a rejected promise on cache misses.
      if (result.kind !== "ready") throw new Error(result.kind);

      return result.source;
    }).getEntrypoint();
  }
}
