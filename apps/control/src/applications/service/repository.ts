import type { CurrentApplication, TokenOperation } from "../domain/token.ts";
import type { TokenHash } from "../domain/credential.ts";
import type {
  Application,
  ApplicationName,
  OperationKey,
  PrimaryDomain,
} from "../../../../../packages/contracts/application.ts";
import type { Hostname } from "../../../../../packages/contracts/route-manifest.ts";

// Application reads and writes resolve the primary address through this port
// so that the domains slice owns the binding table.
export interface PrimaryBindings {
  primaryDomain(applicationId: Application["id"]): PrimaryDomain | undefined;
  primaryDomains(
    applicationIds: readonly Application["id"][],
  ): Map<Application["id"], PrimaryDomain>;
  applicationIdFor(hostname: Hostname): Application["id"] | undefined;
}

export interface PrimaryBindingTransaction {
  primaryDomain(applicationId: Application["id"]): PrimaryDomain | undefined;
  bindPrimary(applicationId: Application["id"], domain: PrimaryDomain): void;
}

export interface ApplicationTransaction {
  readonly current: CurrentApplication | undefined;
  tokenOperation(key: OperationKey): TokenOperation | undefined;
  recordTokenOperation(key: OperationKey, receipt: TokenOperation): void;
  register(domain: PrimaryDomain): Application;
  saveToken(application: Application, tokenHash: TokenHash): Application;
}

export interface ApplicationRepository {
  get(name: ApplicationName): Application | undefined;
  list(): Application[];
  hasHostname(hostname: string): boolean;
  findCredential(
    hash: TokenHash,
  ): { application: Application; tokenHash: TokenHash } | undefined;
  transaction<T>(
    name: ApplicationName,
    apply: (tx: ApplicationTransaction) => T,
  ): T;
}
