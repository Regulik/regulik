import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import { ArtifactStore } from "./artifact-store.ts";
import type {
  Bindings,
  Fetcher,
  WorkerCode,
  WorkerLoader,
} from "./bindings.ts";

// workerd keeps only the message of an error thrown while loading code. The
// prefix keeps an application's own errors from looking like a load failure.
const loadFailure = "regulik-load-failure:";

export function isLoadFailure(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith(loadFailure);
}

// workerd also keeps a failed load under its key, for as long as the key is
// cached. This says which key of a release is in use. It is lost together with
// that cache on restart.
const generations = new Map<string, number>();

// Bounds the walk past keys that had failed before this isolate started.
const maxAttempts = 5;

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
    return { fetch: (request) => this.#fetchActive(route, request) };
  }

  async #fetchActive(
    route: RouteManifest,
    request: Request,
  ): Promise<Response> {
    const release = JSON.stringify([
      route.applicationId,
      route.releaseId,
      route.artifactHash,
      route.compatibilityDate,
      route.compatibilityFlags,
    ]);

    for (let attempt = 1;; attempt++) {
      const generation = generations.get(release) ?? 0;

      try {
        return await this.#worker(route, release + "#" + generation)
          .fetch(request);
      } catch (error) {
        if (!isLoadFailure(error)) throw error;

        // A new key is worth taking only once the artifact loads again.
        const code = await this.#artifacts.load(route);
        if (code.kind !== "ready") throw error;

        // Another request may have moved on already.
        if ((generations.get(release) ?? 0) === generation) {
          generations.set(release, generation + 1);
        }

        // A body is consumed by the first attempt. The next request succeeds.
        if (request.body !== null || attempt === maxAttempts) throw error;
      }
    }
  }

  #worker(route: RouteManifest, key: string): Fetcher {
    return this.#loader.get(key, async () => {
      const result = await this.#artifacts.load(route);

      // workerd requires a WorkerCode or a rejected promise on cache misses.
      if (result.kind !== "ready") throw new Error(loadFailure + result.kind);

      return result.source;
    }).getEntrypoint();
  }
}
