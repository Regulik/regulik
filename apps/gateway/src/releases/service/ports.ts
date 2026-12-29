import type {
  ProbeFailure,
  RouteResult,
} from "../../../../../packages/contracts/gateway.ts";
import type {
  Hostname,
  RouteManifest,
} from "../../../../../packages/contracts/route-manifest.ts";

export interface ProbeResult {
  readonly kind: "healthy" | ProbeFailure;
  // Set only when the release itself is at fault.
  readonly detail?: string | undefined;
}

export interface PublishedRoutes {
  read(host: Hostname): Promise<RouteResult>;
}

export interface ReleaseProbe {
  candidate(route: RouteManifest): Promise<ProbeResult>;
  active(route: RouteManifest): Promise<ProbeResult>;
}
