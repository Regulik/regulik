import type {
  ProbeFailure,
  RouteResult,
} from "../../../../../packages/contracts/gateway.ts";
import type {
  Hostname,
  RouteManifest,
} from "../../../../../packages/contracts/route-manifest.ts";

export type ProbeResult = "healthy" | ProbeFailure;

export interface PublishedRoutes {
  read(host: Hostname): Promise<RouteResult>;
}

export interface ReleaseProbe {
  candidate(route: RouteManifest): Promise<ProbeResult>;
  active(route: RouteManifest): Promise<ProbeResult>;
}
