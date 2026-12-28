import { and, eq, inArray } from "drizzle-orm";
import * as v from "valibot";
import type { PrimaryDomain } from "../../../../../../packages/contracts/application.ts";
import {
  type Hostname,
  routeManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import type {
  ApplicationId,
  DomainBindingRepository,
} from "../../service/repository.ts";
import { toPrimaryDomain } from "./rows.ts";
import { domainBindings } from "./tables.ts";

const { applicationId: applicationIdSchema } = routeManifest.entries;

export class SqliteDomainBindingRepository implements DomainBindingRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  primaryDomain(applicationId: ApplicationId): PrimaryDomain | undefined {
    return this.primaryDomains([applicationId]).get(applicationId);
  }

  primaryDomains(
    applicationIds: readonly ApplicationId[],
  ): Map<ApplicationId, PrimaryDomain> {
    if (applicationIds.length === 0) return new Map();

    const rows = this.#db.select({
      applicationId: domainBindings.applicationId,
      hostname: domainBindings.hostname,
      state: domainBindings.state,
    })
      .from(domainBindings)
      .where(and(
        inArray(domainBindings.applicationId, [...applicationIds]),
        eq(domainBindings.kind, "primary"),
      ))
      .all();

    // Column types are not checked by SQLite or Drizzle, so parse stored rows.
    return new Map(rows.map((row) => [
      v.parse(applicationIdSchema, row.applicationId),
      toPrimaryDomain(row),
    ]));
  }

  applicationIdFor(name: Hostname): ApplicationId | undefined {
    const row = this.#db.select({
      applicationId: domainBindings.applicationId,
    })
      .from(domainBindings)
      .where(eq(domainBindings.hostname, name))
      .get();

    return row && v.parse(applicationIdSchema, row.applicationId);
  }
}
