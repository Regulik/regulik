import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import { unavailable } from "../../../shared/infra/workerd/failure.ts";
import type { ReleaseWorkers } from "../../../shared/infra/workerd/release-workers.ts";
import type { RouteStore } from "../../../shared/infra/workerd/route-store.ts";
import { isPrivateHeader } from "../../domain/headers.ts";
import { normalizeHost } from "../../domain/hostname.ts";

export class Dispatcher {
  readonly #routes: RouteStore;
  readonly #workers: ReleaseWorkers;

  constructor(routes: RouteStore, workers: ReleaseWorkers) {
    this.#routes = routes;
    this.#workers = workers;
  }

  async dispatch(request: Request): Promise<Response> {
    const host = normalizeHost(request.headers.get("host") ?? "");
    if (!host) return errorResponse("not-found");

    const result = await this.#routes.read(host);
    if (result.kind !== "found") return errorResponse(result.kind);

    const response = await this.#workers.active(result.route)
      .fetch(withoutPrivateHeaders(request))
      .catch(unavailable);

    return response === "unavailable" ? errorResponse(response) : response;
  }
}

function withoutPrivateHeaders(request: Request): Request {
  const forwarded = new Request(request);

  for (const name of [...forwarded.headers.keys()]) {
    if (isPrivateHeader(name)) forwarded.headers.delete(name);
  }

  return forwarded;
}
