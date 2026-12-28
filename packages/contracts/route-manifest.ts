import * as v from "valibot";
import { multiLabelDnsName } from "./hostname.ts";

export const routeFileSuffix = ".json";

// Both hostname and suffix are ASCII, so each character uses one byte.
const maxHostnameLength = 255 - routeFileSuffix.length;

export const hostname = v.pipe(
  multiLabelDnsName,
  v.maxLength(maxHostnameLength),
  v.brand("Hostname"),
);

export type Hostname = v.InferOutput<typeof hostname>;

const id = v.pipe(v.string(), v.regex(/^[A-Za-z0-9_-]{1,128}$/));

const revisionNumber = v.pipe(
  v.number(),
  v.safeInteger(),
  v.maxValue(Number.MAX_SAFE_INTEGER),
);

export const revision = v.pipe(
  revisionNumber,
  v.minValue(0),
  v.brand("Revision"),
);

export type Revision = v.InferOutput<typeof revision>;

export const initialRevision = v.parse(revision, 0);

const earliestDate = "2021-11-01";
const latestDate = "2026-12-16";

export const routeManifest = v.strictObject({
  schemaVersion: v.literal(1),
  applicationId: v.pipe(id, v.brand("ApplicationId")),
  hostname,
  releaseId: v.pipe(id, v.brand("ReleaseId")),
  artifactHash: v.pipe(
    v.string(),
    v.regex(/^[0-9a-f]{64}$/),
    v.brand("ArtifactHash"),
  ),
  compatibilityDate: v.pipe(
    v.string(),
    v.isoDate(),
    v.description(
      `Supported dates range from ${earliestDate} to ${latestDate}.`,
    ),
    v.minValue(earliestDate),
    v.maxValue(latestDate),
    v.check((date) => new Date(date).toJSON()?.slice(0, 10) === date),
  ),
  compatibilityFlags: v.pipe(v.array(v.string()), v.maxLength(0)),
  revision: v.pipe(revisionNumber, v.minValue(1), v.brand("Revision")),
});

export type RouteManifest = v.InferOutput<typeof routeManifest>;
