import { candidateFailure, unavailable } from "../runtime/failure.ts";
import type { RouteManifest } from "../../../../packages/contracts/route-manifest.ts";
import { active, type Bindings, code } from "../runtime/index.ts";

export async function probe(
  env: Bindings,
  route: RouteManifest,
  mode: "validate" | "confirm",
): Promise<
  | "healthy"
  | "unhealthy"
  | "timeout"
  | "invalid-artifact"
  | "artifact-unavailable"
  | "artifact-too-large"
  | "unavailable"
> {
  let worker;

  if (mode === "validate") {
    const result = await code(env, route);

    if (result.kind !== "ready") return result.kind;

    try {
      worker = env.loader.load(result.source).getEntrypoint();
    } catch (error) {
      return candidateFailure(error);
    }
  } else {
    worker = active(env, route);
  }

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

    return mode === "validate" ? candidateFailure(error) : unavailable(error);
  }

  void response.body?.cancel();

  if (signal.aborted) return "timeout";

  return response.ok ? "healthy" : "unhealthy";
}
