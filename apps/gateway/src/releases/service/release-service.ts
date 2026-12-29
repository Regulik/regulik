import type { PublicationCheckFailure } from "../../../../../packages/contracts/gateway.ts";
import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import type { ProbeResult, PublishedRoutes, ReleaseProbe } from "./ports.ts";
import { matchesPublished } from "./publication.ts";

export class ReleaseService {
  readonly #routes: PublishedRoutes;
  readonly #probe: ReleaseProbe;

  constructor(routes: PublishedRoutes, probe: ReleaseProbe) {
    this.#routes = routes;
    this.#probe = probe;
  }

  validate(route: RouteManifest): Promise<ProbeResult> {
    return this.#probe.candidate(route);
  }

  async confirm(
    route: RouteManifest,
  ): Promise<{ readonly kind: PublicationCheckFailure } | ProbeResult> {
    const publication = await matchesPublished(this.#routes, route);
    if (publication !== "match") return { kind: publication };

    return await this.#probe.active(route);
  }
}
