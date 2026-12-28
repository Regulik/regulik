import { sql } from "drizzle-orm";
import {
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import {
  type DomainState,
  domainState,
} from "../../../../../../packages/contracts/application.ts";
import {
  type Hostname,
  initialRevision,
  type Revision,
  type RouteManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type {
  DomainBinding,
  DomainBindingId,
} from "../../domain/domain-binding.ts";

// The foreign key to applications is declared in the migration: slices do not
// import each other's adapters.
export const domainBindings = sqliteTable("domainBindings", {
  id: text().$type<DomainBindingId>().primaryKey(),
  applicationId: text().$type<RouteManifest["applicationId"]>().notNull(),
  hostname: text().$type<Hostname>().notNull().unique(),
  kind: text({ enum: ["primary", "custom"] }).$type<DomainBinding["kind"]>()
    .notNull().default("primary"),
  state: text({ enum: domainState.options })
    .$type<DomainState>().notNull().default("pending"),
  revision: integer().$type<Revision>().notNull().default(initialRevision),
  createdAt: integer({ mode: "timestamp_ms" }).notNull(),
}, (table) => [
  uniqueIndex("domainBindings_applicationId_primary").on(table.applicationId)
    .where(sql`${table.kind} = 'primary'`),
]);
