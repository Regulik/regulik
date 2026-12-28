import * as v from "valibot";
import { installationRevision } from "../../../../../../packages/contracts/installation.ts";
import {
  applicationsDomain,
  controlOrigin,
  type Installation,
} from "../../domain/installation.ts";

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
const installationRow = v.object({
  controlOrigin,
  applicationsDomain,
  revision: installationRevision,
});

export function toInstallation(row: unknown): Installation {
  return v.parse(installationRow, row);
}
