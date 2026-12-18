import { unavailable } from "./failure.ts";
import * as v from "valibot";
import {
  routeFileSuffix,
  type RouteManifest,
  routeManifest,
} from "../../../../packages/contracts/route-manifest.ts";

interface Fetcher {
  fetch(request: Request): Promise<Response>;
}

interface WorkerStub {
  getEntrypoint(): Fetcher;
}

export interface Bindings {
  routes: Fetcher;
  artifacts: Fetcher;
  loader: {
    get(key: string, init: () => Promise<WorkerCode>): WorkerStub;
    load(source: WorkerCode): WorkerStub;
  };
}

type RouteResult =
  | { kind: "found"; route: RouteManifest }
  | { kind: "not-found" }
  | { kind: "storage-unavailable" }
  | { kind: "invalid-manifest" }
  | { kind: "hostname-mismatch" };

export async function readRoute(
  env: Bindings,
  host: string,
): Promise<RouteResult> {
  const response = await env.routes.fetch(
    new Request("https://routes/" + host + routeFileSuffix),
  ).catch(unavailable);

  if (response === "unavailable") return { kind: "storage-unavailable" };
  if (response.status === 404) return { kind: "not-found" };
  if (!response.ok) return { kind: "storage-unavailable" };

  const data: unknown = await response.json().catch(() => null);
  const parsed = v.safeParse(routeManifest, data);

  if (!parsed.success) return { kind: "invalid-manifest" };
  if (parsed.output.hostname !== host) return { kind: "hostname-mismatch" };

  return { kind: "found", route: parsed.output };
}

interface WorkerCode {
  compatibilityDate: string;
  compatibilityFlags: string[];
  globalOutbound: null;
  mainModule: string;
  modules: Record<string, string>;
}

type CodeResult =
  | { kind: "ready"; source: WorkerCode }
  | { kind: "artifact-unavailable" }
  | { kind: "artifact-too-large" }
  | { kind: "invalid-artifact" };

export async function code(
  env: Pick<Bindings, "artifacts">,
  route: RouteManifest,
): Promise<CodeResult> {
  const { artifactHash, compatibilityDate, compatibilityFlags } = route;
  const response = await env.artifacts.fetch(
    new Request("https://artifacts/sha256/" + artifactHash + ".js"),
  ).catch(unavailable);

  if (response === "unavailable" || !response.ok || !response.body) {
    return { kind: "artifact-unavailable" };
  }

  const buffer = new Uint8Array(1_000_000);
  const reader = response.body.getReader();
  let size = 0;

  while (true) {
    const chunk = await reader.read().catch(() => null);
    if (!chunk) return { kind: "artifact-unavailable" };
    if (chunk.done) break;

    if (size + chunk.value.length > buffer.length) {
      await reader.cancel().catch(() => undefined);
      return { kind: "artifact-too-large" };
    }

    buffer.set(chunk.value, size);
    size += chunk.value.length;
  }

  const bytes = buffer.subarray(0, size);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

  if (
    !size ||
    Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("") !==
      artifactHash
  ) return { kind: "invalid-artifact" };

  const decoder = new TextDecoder("utf-8", { fatal: true });
  let source: string;

  try {
    source = decoder.decode(bytes);
  } catch {
    return { kind: "invalid-artifact" };
  }

  return {
    kind: "ready",
    source: {
      compatibilityDate,
      compatibilityFlags,
      globalOutbound: null,
      mainModule: "worker.js",
      modules: { "worker.js": source },
    },
  };
}

export function active(env: Bindings, route: RouteManifest): Fetcher {
  const key = JSON.stringify([
    route.applicationId,
    route.releaseId,
    route.artifactHash,
    route.compatibilityDate,
    route.compatibilityFlags,
  ]);

  return env.loader.get(key, async () => {
    const result = await code(env, route);

    // workerd requires a WorkerCode or a rejected promise on cache misses.
    if (result.kind !== "ready") throw new Error(result.kind);

    return result.source;
  }).getEntrypoint();
}
