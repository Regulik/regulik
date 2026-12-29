import * as v from "valibot";
import { operationKey } from "../../../../../../packages/contracts/application.ts";
import { failureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { routeManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Deployment, Operation } from "../../domain/deployment.ts";

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
const deploymentRow = v.object({
  id: v.string(),
  manifest: routeManifest,
  status: v.picklist(["pending", "applied", "failed"]),
  error: v.nullable(failureDetail),
  createdAt: v.date(),
});

export function toDeployment(row: unknown): Deployment {
  const { error, ...deployment } = v.parse(deploymentRow, row);
  return { ...deployment, error: error ?? undefined };
}

const operation = {
  key: operationKey,
  applicationId: routeManifest.entries.applicationId,
  baseRevision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  deploymentId: v.nullable(v.string()),
};

const operationRow = v.variant("kind", [
  v.object({
    ...operation,
    kind: v.literal("deploy"),
    artifactHash: routeManifest.entries.artifactHash,
    compatibilityDate: routeManifest.entries.compatibilityDate,
  }),
  v.object({ ...operation, kind: v.literal("reconcile") }),
]);

export function toOperation(row: unknown): Operation {
  const parsed = v.parse(operationRow, row);
  const { key, applicationId, baseRevision } = parsed;

  return {
    key,
    applicationId,
    baseRevision,
    deploymentId: parsed.deploymentId ?? undefined,
    request: parsed.kind === "deploy"
      ? {
        kind: "deploy",
        artifactHash: parsed.artifactHash,
        compatibilityDate: parsed.compatibilityDate,
      }
      : { kind: "reconcile" },
  };
}
