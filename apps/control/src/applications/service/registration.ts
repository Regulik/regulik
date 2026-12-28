import type { Hostname } from "../../../../../packages/contracts/route-manifest.ts";
import type { ApplicationName } from "../../../../../packages/contracts/application.ts";
import { decideRegistration } from "../domain/registration.ts";
import type { ApplicationTransaction } from "./repository.ts";

export interface ApplicationsDomainSource {
  applicationsDomain(): Hostname;
}

function getOrRegisterApplication(
  tx: ApplicationTransaction,
  name: ApplicationName,
  domains: ApplicationsDomainSource,
  allowCreate: boolean,
) {
  const decision = decideRegistration(
    name,
    // Read settings under the same write lock that protects the binding.
    domains.applicationsDomain(),
    allowCreate,
    tx.current?.application,
  );
  if ("error" in decision) return decision;

  const application = decision.kind === "register"
    ? tx.register(decision.domain)
    : decision.application;
  return { application };
}

export { getOrRegisterApplication };
