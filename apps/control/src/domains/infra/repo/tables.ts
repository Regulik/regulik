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
export const domainBindings = sqliteTable("domain_bindings", {
  id: text("id").$type<DomainBindingId>().primaryKey(),
  applicationId: text("application_id").$type<RouteManifest["applicationId"]>()
    .notNull(),
  hostname: text("hostname").$type<Hostname>().notNull().unique(),
  kind: text("kind", { enum: ["primary", "custom"] })
    .$type<DomainBinding["kind"]>().notNull().default("primary"),
  state: text("state", { enum: domainState.options })
    .$type<DomainState>().notNull().default("pending"),
  revision: integer("revision").$type<Revision>().notNull().default(
    initialRevision,
  ),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, (table) => [
  uniqueIndex("domain_bindings_application_id_primary")
    .on(table.applicationId)
    .where(sql`${table.kind} = 'primary'`),
]);
