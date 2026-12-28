import {
  type InstallationRevision,
  installationRevision,
} from "../../../../../../packages/contracts/installation.ts";
import * as v from "valibot";
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type {
  ApplicationsDomain,
  ControlOrigin,
} from "../../domain/installation.ts";

export const installation = sqliteTable("installation", {
  id: integer("id").primaryKey(),
  controlOrigin: text("control_origin").$type<ControlOrigin>().notNull(),
  applicationsDomain: text("applications_domain").$type<ApplicationsDomain>()
    .notNull(),
  revision: integer("revision").$type<InstallationRevision>().notNull()
    .default(v.parse(installationRevision, 1)),
});
