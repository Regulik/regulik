import * as v from "valibot";
import type { RouteResult } from "../../../../../../packages/contracts/gateway.ts";
import {
  type Hostname,
  routeFileSuffix,
  routeManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { Fetcher } from "./bindings.ts";
import { unavailable } from "./failure.ts";

export class RouteStore {
  readonly #routes: Fetcher;

  constructor(routes: Fetcher) {
    this.#routes = routes;
  }

  async read(host: Hostname): Promise<RouteResult> {
    const response = await this.#routes.fetch(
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
}
