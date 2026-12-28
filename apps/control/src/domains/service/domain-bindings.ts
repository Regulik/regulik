import type { PrimaryDomain } from "../../../../../packages/contracts/application.ts";
import type { Hostname } from "../../../../../packages/contracts/route-manifest.ts";
import type { ApplicationId, DomainBindingRepository } from "./repository.ts";

export class DomainBindings {
  readonly #repository: DomainBindingRepository;

  constructor(repository: DomainBindingRepository) {
    this.#repository = repository;
  }

  primaryDomain(applicationId: ApplicationId): PrimaryDomain | undefined {
    return this.#repository.primaryDomain(applicationId);
  }

  primaryDomains(
    applicationIds: readonly ApplicationId[],
  ): Map<ApplicationId, PrimaryDomain> {
    return this.#repository.primaryDomains(applicationIds);
  }

  applicationIdFor(hostname: Hostname): ApplicationId | undefined {
    return this.#repository.applicationIdFor(hostname);
  }
}
