import * as v from "valibot";
import { failureDetail } from "../../../../../../packages/contracts/failure-detail.ts";
import { routeManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Release } from "../../domain/release.ts";

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
const {
  applicationId,
  releaseId,
  artifactHash,
  compatibilityDate,
  compatibilityFlags,
} = routeManifest.entries;

const identity = {
  id: releaseId,
  applicationId,
  artifactHash,
  compatibilityDate,
  compatibilityFlags,
  createdAt: v.date(),
};

const releaseRow = v.variant("validationStatus", [
  v.object({
    ...identity,
    validationStatus: v.picklist(["uploaded", "validating"]),
  }),
  v.object({
    ...identity,
    validationStatus: v.literal("validated"),
    validatedAt: v.date(),
  }),
  v.object({
    ...identity,
    validationStatus: v.literal("failed"),
    validationError: v.picklist([
      "bundle_rejected",
      "health_check_failed",
      "health_check_timeout",
    ]),
    validationDetail: v.nullable(failureDetail),
  }),
]);

export function toRelease(row: unknown): Release {
  const parsed = v.parse(releaseRow, row);
  const { id, applicationId, artifactHash, createdAt } = parsed;
  const release = {
    id,
    applicationId,
    artifactHash,
    compatibilityDate: parsed.compatibilityDate,
    compatibilityFlags: parsed.compatibilityFlags,
    createdAt,
  };

  switch (parsed.validationStatus) {
    case "validated":
      return {
        ...release,
        validation: { status: "validated", validatedAt: parsed.validatedAt },
      };
    case "failed":
      return {
        ...release,
        validation: {
          status: "failed",
          error: parsed.validationError,
          detail: parsed.validationDetail ?? undefined,
        },
      };
    default:
      return { ...release, validation: { status: parsed.validationStatus } };
  }
}
