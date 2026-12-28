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
  id: text().$type<RouteManifest["applicationId"]>().primaryKey(),
  name: text().$type<ApplicationName>().notNull().unique(),
  activeReleaseId: text().$type<RouteManifest["releaseId"]>(),
  tokenGeneration: integer().$type<TokenGeneration>().notNull().default(
    initialTokenGeneration,
  ),
  revision: integer().$type<Revision>().notNull().default(initialRevision),
  createdAt: integer({ mode: "timestamp_ms" }).notNull(),
});

export const credentials = sqliteTable("credentials", {
  applicationId: text().$type<RouteManifest["applicationId"]>().primaryKey()
    .references(() => applications.id),
  tokenHash: text().$type<TokenHash>().notNull().unique(),
  createdAt: integer({ mode: "timestamp_ms" }).notNull(),
});

export const tokenOperations = sqliteTable("tokenOperations", {
  operationKey: text().$type<OperationKey>().primaryKey(),
  operation: text({ enum: ["create", "rotate"] }).notNull().default("rotate"),
  allowCreate: integer({ mode: "boolean" }).notNull().default(false),
  applicationId: text().$type<RouteManifest["applicationId"]>().notNull()
    .references(() => applications.id),
  generation: integer().$type<TokenGeneration>().notNull(),
}, (table) => [unique().on(table.applicationId, table.generation)]);
