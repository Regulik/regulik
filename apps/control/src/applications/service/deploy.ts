import type { SessionCheck } from "../../shared/service/session.ts";
import type { ApplicationName } from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import {
  type ApplicationsDomainSource,
  getOrRegisterApplication,
} from "./registration.ts";
import type { ApplicationRepository } from "./repository.ts";

function deploy(
  repository: ApplicationRepository,
  domains: ApplicationsDomainSource,
  name: ApplicationName,
  allowCreate: boolean,
  session: SessionCheck,
) {
  return repository.transaction(name, (tx) => {
    if (!session.isActive()) return { error: "unauthorized" as const };

    const result = getOrRegisterApplication(tx, name, domains, allowCreate);
    if ("error" in result) return result;

    return { application: describe(result.application) };
  });
}

export { deploy };
