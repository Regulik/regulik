import * as v from "valibot";
import {
  domainState,
  type PrimaryDomain,
} from "../../../../../../packages/contracts/application.ts";
import { hostname } from "../../../../../../packages/contracts/route-manifest.ts";

const primaryDomainRow = v.object({ hostname, state: domainState });

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
export function toPrimaryDomain(row: unknown): PrimaryDomain {
  return v.parse(primaryDomainRow, row);
}
