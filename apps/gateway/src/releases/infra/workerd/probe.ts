import { toFailureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import type { ProbeFailure } from "../../../../../../packages/contracts/gateway.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import { ArtifactStore } from "../../../shared/infra/workerd/artifact-store.ts";
import type {
  Bindings,
  Fetcher,
} from "../../../shared/infra/workerd/bindings.ts";
import {
  candidateFailure,
  isStartupFailure,
  unavailable,
} from "../../../shared/infra/workerd/failure.ts";
import {
  isLoadFailure,
  ReleaseWorkers,
} from "../../../shared/infra/workerd/release-workers.ts";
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
    if (code.kind !== "ready") return { kind: code.kind };

    let worker: Fetcher;

    try {
      worker = this.#workers.fresh(code.source);
    } catch (error) {
      return logged(error, candidateFailure(error));
    }

    return await checkHealth(worker, route, startedCandidateFailure);
  }

  async active(route: RouteManifest): Promise<ProbeResult> {
    let worker: Fetcher;

    try {
      worker = this.#workers.active(route);
    } catch (error) {
      return logged(error, unavailable(error));
    }

    return await checkHealth(worker, route, activeFailure);
  }
}

// Only failures without a verdict are logged: their cause is not returned.
function logged(error: unknown, kind: ProbeFailure): ProbeResult {
  if (kind === "unavailable") console.error("Release probe failed", error);

  return { kind };
}

// Stack frames are left out.
function describeError(error: unknown): string | undefined {
  const text = error instanceof Error
    ? error.name + ": " + error.message
    : String(error);

  return toFailureDetail(
    text.split("\n").filter((line) => !/^\s+at /.test(line)).join("\n"),
  );
}

// The candidate's code is all that runs here, so its failures are its own.
function startedCandidateFailure(error: unknown): ProbeResult {
  const kind = isStartupFailure(error) ? "invalid-artifact" : "unhealthy";

  return { kind, detail: describeError(error) };
}

// The published release loads its code on first use, so loading fails here too.
function activeFailure(error: unknown): ProbeResult {
  if (isLoadFailure(error)) return logged(error, unavailable(error));

  return { kind: "unhealthy", detail: describeError(error) };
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
    if (signal.aborted) return { kind: "timeout" };

    return classifyFailure(error);
  }

  void response.body?.cancel();

  if (signal.aborted) return { kind: "timeout" };

  return response.ok
    ? { kind: "healthy" }
    : { kind: "unhealthy", detail: "HTTP " + response.status };
}
