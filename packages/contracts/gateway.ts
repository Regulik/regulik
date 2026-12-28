import type { RouteManifest } from "./route-manifest.ts";

export type RouteResult =
  | { kind: "found"; route: RouteManifest }
  | { kind: "not-found" }
  | { kind: "storage-unavailable" }
  | { kind: "invalid-manifest" }
  | { kind: "hostname-mismatch" };

export type RouteFailure = Exclude<RouteResult["kind"], "found">;

export type ArtifactFailure =
  | "artifact-unavailable"
  | "artifact-too-large"
  | "invalid-artifact";

// A missing route during confirmation is a publication conflict.
export type PublicationCheckFailure =
  | "conflict"
  | Exclude<RouteFailure, "not-found">;

export type ProbeFailure =
  | ArtifactFailure
  | "unhealthy"
  | "timeout"
  | "unavailable";
