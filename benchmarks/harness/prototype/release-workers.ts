// BENCHMARK PROTOTYPE, NOT PRODUCT CODE.
// Replaces the Gateway's ReleaseWorkers at build time to measure whether the
// Gateway can bound memory itself: it keeps the product's named
// `loader.get()` and unloads the least recently used idle isolate by asking it
// to call `abortIsolate()`, which removes it from workerd's loader map.
// Not handled: responses still streaming, failed loads, generations.
import type { RouteManifest } from "../../../packages/contracts/route-manifest.ts";
import { ArtifactStore } from "../../../apps/gateway/src/shared/infra/workerd/artifact-store.ts";
import type {
  Bindings,
  Fetcher,
  WorkerCode,
  WorkerLoader,
} from "../../../apps/gateway/src/shared/infra/workerd/bindings.ts";

declare const LRU_CAPACITY: number;

const loadFailure = "regulik-load-failure:";

// The Gateway strips `x-regulik-*` from client requests, so only it can send this.
const evictHeader = "x-regulik-evict";

const wrapper = `import app from "./worker.js";
import { abortIsolate } from "cloudflare:workers";
export default { fetch(request, env, ctx) {
  if (request.headers.has("${evictHeader}")) abortIsolate("evicted");
  return app.fetch(request, env, ctx);
} };`;

export function isLoadFailure(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith(loadFailure);
}

// Requests in flight per loaded key, in recency order.
const loaded = new Map<string, number>();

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

  fresh(source: WorkerCode): Fetcher {
    return this.#loader.load(source).getEntrypoint();
  }

  active(route: RouteManifest): Fetcher {
    return { fetch: (request) => this.#fetch(route, request) };
  }

  async #fetch(route: RouteManifest, request: Request): Promise<Response> {
    const key = JSON.stringify([route.applicationId, route.releaseId]);
    const active = loaded.get(key) ?? 0;

    // Reinsert to keep insertion order equal to recency order.
    loaded.delete(key);
    loaded.set(key, active + 1);
    await this.#evict();

    try {
      return await this.#loader.get(key, async () => {
        const code = await this.#artifacts.load(route);
        if (code.kind !== "ready") throw new Error(loadFailure + code.kind);

        return {
          ...code.source,
          mainModule: "main.js",
          modules: { ...code.source.modules, "main.js": wrapper },
        };
      }).getEntrypoint().fetch(request);
    } finally {
      loaded.set(key, (loaded.get(key) ?? 1) - 1);
    }
  }

  async #evict(): Promise<void> {
    for (const [key, active] of loaded) {
      if (loaded.size <= LRU_CAPACITY) return;
      if (active > 0) continue;

      loaded.delete(key);
      const stub = this.#loader.get(key, () => {
        throw new Error(loadFailure + "evicted");
      });

      // The abort surfaces here as a rejected request.
      await stub.getEntrypoint()
        .fetch(
          new Request("https://evict/", { headers: { [evictHeader]: "1" } }),
        )
        .catch(() => undefined);
    }
  }
}
