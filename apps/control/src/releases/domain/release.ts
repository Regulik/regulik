import * as v from "valibot";
import {
  type ArtifactHash,
  type RouteManifest,
  routeManifest,
} from "../../../../../packages/contracts/route-manifest.ts";

export type ReleaseId = RouteManifest["releaseId"];

// Why the bundle itself cannot be released.
export type RejectionReason =
  | "bundle_rejected"
  | "health_check_failed"
  | "health_check_timeout";

export type ValidationState =
  | { readonly status: "uploaded" }
  | { readonly status: "validating" }
  | { readonly status: "validated"; readonly validatedAt: Date }
  | {
    readonly status: "failed";
    readonly error: RejectionReason;
    readonly detail?: string | undefined;
  };

// The fields that make two deployments the same release.
export interface ReleaseIdentity {
  readonly applicationId: RouteManifest["applicationId"];
  readonly artifactHash: ArtifactHash;
  readonly compatibilityDate: string;
  readonly compatibilityFlags: readonly string[];
}

export interface Release extends ReleaseIdentity {
  readonly id: ReleaseId;
  readonly validation: ValidationState;
  readonly createdAt: Date;
}

export type ValidationOutcome =
  | { readonly kind: "passed" }
  | {
    readonly kind: "rejected";
    readonly reason: RejectionReason;
    readonly detail?: string | undefined;
  }
  // No verdict: the bundle may be fine.
  | { readonly kind: "unavailable"; readonly detail?: string | undefined };

export function stateAfter(
  outcome: ValidationOutcome,
  now: Date,
): ValidationState {
  switch (outcome.kind) {
    case "passed":
      return { status: "validated", validatedAt: now };
    case "rejected":
      return {
        status: "failed",
        error: outcome.reason,
        detail: outcome.detail,
      };
    case "unavailable":
      return { status: "uploaded" };
  }
}

// The manifest the release would be published with. It is only probed.
export function candidateManifest(
  release: Release,
  hostname: RouteManifest["hostname"],
  currentRevision: number,
): RouteManifest {
  return v.parse(routeManifest, {
    schemaVersion: 1,
    applicationId: release.applicationId,
    hostname,
    releaseId: release.id,
    artifactHash: release.artifactHash,
    compatibilityDate: release.compatibilityDate,
    compatibilityFlags: [...release.compatibilityFlags],
    revision: currentRevision + 1,
  });
}
