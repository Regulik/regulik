import * as v from "valibot";
import {
  applicationName,
  deployToken,
  domainState,
  tokenGeneration,
} from "./application.ts";
import { hostname, revision, routeManifest } from "./route-manifest.ts";

const generation = v.pipe(tokenGeneration, v.metadata({ ref: "Generation" }));
const primaryDomain = v.pipe(
  v.strictObject({ hostname, state: domainState }),
  v.metadata({ ref: "PrimaryDomain" }),
);

export const application = v.pipe(
  v.strictObject({
    id: routeManifest.entries.applicationId,
    name: applicationName,
    domain: primaryDomain,
    url: v.pipe(v.string(), v.url()),
    status: v.picklist(["registered", "ready"]),
    activeReleaseId: v.nullable(routeManifest.entries.releaseId),
    revision,
    tokenGeneration: generation,
    createdAt: v.pipe(v.string(), v.isoTimestamp()),
  }),
  v.metadata({ ref: "Application" }),
);

export const tokenIssued = v.pipe(
  v.strictObject({
    application,
    token: v.pipe(
      deployToken,
      v.description("Shown once. A replay cannot recover this secret."),
    ),
  }),
  v.metadata({ ref: "TokenIssued" }),
);
