import type { PrimaryDomain } from "../../../../../packages/contracts/application.ts";
import type {
  Hostname,
  RouteManifest,
} from "../../../../../packages/contracts/route-manifest.ts";

export type ApplicationId = RouteManifest["applicationId"];

export interface DomainBindingRepository {
  primaryDomain(applicationId: ApplicationId): PrimaryDomain | undefined;
  primaryDomains(
    applicationIds: readonly ApplicationId[],
  ): Map<ApplicationId, PrimaryDomain>;
  applicationIdFor(hostname: Hostname): ApplicationId | undefined;
}
