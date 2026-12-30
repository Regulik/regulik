import * as v from "valibot";
import { applicationName } from "./application.ts";
import { failureDetail } from "./failure-detail.ts";
import { routeManifest } from "./route-manifest.ts";

const { releaseId, revision } = routeManifest.entries;

export const deploymentResult = v.pipe(
  v.strictObject({
    application: applicationName,
    releaseId,
    revision,
    // pending: the route is published, but the Gateway has not confirmed it.
    status: v.picklist(["applied", "pending"]),
    url: v.pipe(v.string(), v.url()),
    detail: v.exactOptional(failureDetail),
  }),
  v.metadata({ ref: "Deployment" }),
);

export type DeploymentResult = v.InferOutput<typeof deploymentResult>;

export const releaseStatus = v.pipe(
  v.strictObject({
    releaseId,
    revision,
    status: v.picklist(["applied", "pending", "failed"]),
  }),
  v.metadata({ ref: "ReleaseStatus" }),
);

export type ReleaseStatus = v.InferOutput<typeof releaseStatus>;
