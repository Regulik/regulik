import type { InstallationRevision } from "../../../../../packages/contracts/installation.ts";
import type { InitialDomains, Installation } from "../domain/installation.ts";

export interface InstallationTransaction {
  readonly current: Installation | undefined;
  insert(installation: InitialDomains): Installation;
  update(
    values: InitialDomains,
    expectedRevision: InstallationRevision,
  ): Installation | undefined;
}

export interface InstallationRepository {
  current(): Installation | undefined;
  transaction<T>(apply: (tx: InstallationTransaction) => T): T;
}
