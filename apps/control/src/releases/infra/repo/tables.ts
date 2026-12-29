import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import type {
  ArtifactHash,
  RouteManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { RejectionReason, ReleaseId } from "../../domain/release.ts";

export const releases = sqliteTable("releases", {
  id: text("id").$type<ReleaseId>().primaryKey(),
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .notNull(),
  artifactHash: text("artifact_hash").$type<ArtifactHash>().notNull(),
  compatibilityDate: text("compatibility_date").notNull(),
  compatibilityFlags: text("compatibility_flags", { mode: "json" })
    .$type<readonly string[]>().notNull(),
  validationStatus: text("validation_status", {
    enum: ["uploaded", "validating", "validated", "failed"],
  }).notNull(),
  validatedAt: integer("validated_at", { mode: "timestamp_ms" }),
  validationError: text("validation_error").$type<RejectionReason>(),
  validationDetail: text("validation_detail"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, (table) => [
  unique().on(
    table.applicationId,
    table.artifactHash,
    table.compatibilityDate,
    table.compatibilityFlags,
  ),
]);
