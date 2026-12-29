import type {
  Revision,
  RouteManifest,
} from "../../../../../packages/contracts/route-manifest.ts";
import type { OperationKey } from "../../../../../packages/contracts/application.ts";
import * as v from "valibot";
import { routeManifest } from "../../../../../packages/contracts/route-manifest.ts";

export interface Deployment {
  readonly id: string;
  // The saved intent: recovery needs nothing else to publish again.
  readonly manifest: RouteManifest;
  readonly status: "pending" | "applied" | "failed";
  // Why it is not applied.
  readonly error?: string | undefined;
  readonly createdAt: Date;
}

export type Confirmation =
  | { readonly kind: "confirmed" }
  // The published release answers, but its health check does not pass.
  | { readonly kind: "unhealthy"; readonly detail?: string | undefined }
  // No verdict: the release may well be serving.
  | {
    readonly kind: "unconfirmed";
    readonly detail?: string | undefined;
    readonly unreachable?: boolean | undefined;
  };

// One request to deploy or reconcile, identified by its idempotency key.
export interface Operation {
  readonly key: OperationKey;
  readonly applicationId: RouteManifest["applicationId"];
  readonly request:
    | {
      readonly kind: "deploy";
      readonly artifactHash: RouteManifest["artifactHash"];
      readonly compatibilityDate: string;
    }
    | { readonly kind: "reconcile" };
  // The latest revision when the operation started.
  readonly baseRevision: number;
  // Set once the operation has a deployment. Retries stay with it.
  readonly deploymentId?: string | undefined;
}

export function sameRequest(
  stored: Operation,
  requested: Pick<Operation, "applicationId" | "request">,
): boolean {
  const before = stored.request;
  const after = requested.request;
  if (stored.applicationId !== requested.applicationId) return false;
  if (before.kind === "reconcile") return after.kind === "reconcile";

  return after.kind === "deploy" &&
    before.artifactHash === after.artifactHash &&
    before.compatibilityDate === after.compatibilityDate;
}

export type Intent =
  | { readonly kind: "reuse"; readonly deployment: Deployment }
  | { readonly kind: "create"; readonly revision: RouteManifest["revision"] }
  // Another deployment was published while this one was being prepared.
  | { readonly kind: "conflict" }
  // The previous publication is still unresolved.
  | { readonly kind: "blocked" };

export function decideIntent(
  latest: Deployment | undefined,
  releaseId: RouteManifest["releaseId"],
  applicationRevision: Revision,
  baseRevision: number,
): Intent {
  // Publishing the latest target again repeats it instead of adding a revision.
  if (latest?.manifest.releaseId === releaseId && latest.status !== "failed") {
    return { kind: "reuse", deployment: latest };
  }

  if ((latest?.manifest.revision ?? 0) !== baseRevision) {
    return { kind: "conflict" };
  }
  if (latest?.status === "pending") return { kind: "blocked" };

  const next = Math.max(applicationRevision, baseRevision) + 1;

  return {
    kind: "create",
    revision: v.parse(routeManifest.entries.revision, next),
  };
}

export type Settlement =
  | { readonly kind: "apply" }
  | { readonly kind: "superseded" }
  // The deployment was applied before, and that stays true.
  | { readonly kind: "keep"; readonly detail?: string | undefined }
  | { readonly kind: "fail"; readonly detail?: string | undefined }
  | { readonly kind: "wait"; readonly detail?: string | undefined };

// Decides what a confirmation means for the deployment it was asked about.
export function settle(
  deployment: Deployment,
  latest: Deployment | undefined,
  confirmation: Confirmation,
): Settlement {
  // What the Gateway confirmed is true even if a newer intent exists by now.
  if (confirmation.kind === "confirmed") return { kind: "apply" };
  if (latest?.id !== deployment.id) return { kind: "superseded" };

  const { detail } = confirmation;
  if (latest.status === "applied") return { kind: "keep", detail };

  return {
    kind: confirmation.kind === "unhealthy" ? "fail" : "wait",
    detail,
  };
}
