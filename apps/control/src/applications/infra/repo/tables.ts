import { integer, sqliteTable, text, unique } from "drizzle-orm/sqlite-core";
import {
  type ApplicationName,
  initialTokenGeneration,
  type OperationKey,
  type TokenGeneration,
} from "../../../../../../packages/contracts/application.ts";
import type { TokenHash } from "../../domain/credential.ts";
import {
  initialRevision,
  type Revision,
  type RouteManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";

export const applications = sqliteTable("applications", {
  id: text("id").$type<RouteManifest["applicationId"]>().primaryKey(),
  name: text("name").$type<ApplicationName>().notNull().unique(),
  activeReleaseId: text("active_release_id").$type<
    RouteManifest["releaseId"]
  >(),
  tokenGeneration: integer("token_generation").$type<TokenGeneration>()
    .notNull()
    .default(initialTokenGeneration),
  revision: integer("revision").$type<Revision>().notNull().default(
    initialRevision,
  ),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const credentials = sqliteTable("credentials", {
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .primaryKey().references(() => applications.id),
  tokenHash: text("token_hash").$type<TokenHash>().notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const tokenOperations = sqliteTable("token_operations", {
  operationKey: text("operation_key").$type<OperationKey>().primaryKey(),
  operation: text("operation", { enum: ["create", "rotate"] }).notNull()
    .default("rotate"),
  allowCreate: integer("allow_create", { mode: "boolean" }).notNull().default(
    false,
  ),
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .notNull().references(() => applications.id),
  generation: integer("generation").$type<TokenGeneration>().notNull(),
}, (table) => [unique().on(table.applicationId, table.generation)]);
