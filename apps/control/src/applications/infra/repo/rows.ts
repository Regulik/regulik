import * as v from "valibot";
import {
  type Application,
  applicationName,
  operationKey,
  type PrimaryDomain,
  tokenGeneration,
} from "../../../../../../packages/contracts/application.ts";
import {
  revision,
  routeManifest,
} from "../../../../../../packages/contracts/route-manifest.ts";
import type { TokenOperation } from "../../domain/token.ts";

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
const { applicationId, releaseId } = routeManifest.entries;

const applicationRow = v.object({
  id: applicationId,
  name: applicationName,
  activeReleaseId: v.nullable(releaseId),
  tokenGeneration,
  revision,
  createdAt: v.date(),
});

const tokenOperationRow = v.object({
  operationKey,
  applicationId,
  operation: v.picklist(["create", "rotate"]),
  generation: tokenGeneration,
  allowCreate: v.boolean(),
});

export function toApplication(
  row: unknown,
  domain: PrimaryDomain,
): Application {
  return { ...v.parse(applicationRow, row), domain };
}

export function toTokenOperation(row: unknown): TokenOperation {
  const { operationKey: _key, ...operation } = v.parse(tokenOperationRow, row);
  return operation;
}
