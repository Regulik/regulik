import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import { ArtifactStore } from "../../../shared/infra/workerd/artifact-store.ts";
import type {
  Bindings,
  Fetcher,
} from "../../../shared/infra/workerd/bindings.ts";
import {
  candidateFailure,
  unavailable,
} from "../../../shared/infra/workerd/failure.ts";
import { ReleaseWorkers } from "../../../shared/infra/workerd/release-workers.ts";
import type { ProbeResult, ReleaseProbe } from "../../service/ports.ts";

export class WorkerReleaseProbe implements ReleaseProbe {
  readonly #artifacts: ArtifactStore;
  readonly #workers: ReleaseWorkers;

  constructor(artifacts: ArtifactStore, workers: ReleaseWorkers) {
    this.#artifacts = artifacts;
    this.#workers = workers;
  }

  static fromBindings(env: Bindings): WorkerReleaseProbe {
    return new WorkerReleaseProbe(
      new ArtifactStore(env.artifacts),
      ReleaseWorkers.fromBindings(env),
    );
  }

  async candidate(route: RouteManifest): Promise<ProbeResult> {
    const code = await this.#artifacts.load(route);
    if (code.kind !== "ready") return code.kind;

    let worker: Fetcher;

    try {
      worker = this.#workers.fresh(code.source);
    } catch (error) {
      return candidateFailure(error);
    }

    return await checkHealth(worker, route, candidateFailure);
  }

  async active(route: RouteManifest): Promise<ProbeResult> {
    return await checkHealth(this.#workers.active(route), route, unavailable);
  }
}

async function checkHealth(
  worker: Fetcher,
  route: RouteManifest,
  classifyFailure: (error: unknown) => ProbeResult,
): Promise<ProbeResult> {
  const signal = AbortSignal.timeout(5000);
  const request = new Request(
    "https://" + route.hostname + "/_platform/health",
    { signal, redirect: "manual" },
  );

  let response: Response;

  try {
    response = await worker.fetch(request);
  } catch (error) {
    if (signal.aborted) return "timeout";

    return classifyFailure(error);
  }

  void response.body?.cancel();

  if (signal.aborted) return "timeout";

  return response.ok ? "healthy" : "unhealthy";
}
