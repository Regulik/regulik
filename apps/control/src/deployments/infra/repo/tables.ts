import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import type { OperationKey } from "../../../../../../packages/contracts/application.ts";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";

export const deployments = sqliteTable("deployments", {
  id: text("id").primaryKey(),
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .notNull(),
  releaseId: text("release_id").$type<RouteManifest["releaseId"]>().notNull(),
  revision: integer("revision").$type<RouteManifest["revision"]>().notNull(),
  manifest: text("manifest", { mode: "json" }).$type<RouteManifest>()
    .notNull(),
  status: text("status", { enum: ["pending", "applied", "failed"] })
    .notNull(),
  error: text("error"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, (table) => [unique().on(table.applicationId, table.revision)]);

export const deploymentOperations = sqliteTable("deployment_operations", {
  key: text("operation_key").$type<OperationKey>().primaryKey(),
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .notNull(),
  kind: text("kind", { enum: ["deploy", "reconcile"] }).notNull(),
  artifactHash: text("artifact_hash").$type<RouteManifest["artifactHash"]>(),
  compatibilityDate: text("compatibility_date"),
  baseRevision: integer("base_revision").notNull(),
  deploymentId: text("deployment_id"),
});
