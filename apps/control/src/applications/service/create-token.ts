import type {
  ApplicationName,
  OperationKey,
} from "../../../../../packages/contracts/application.ts";
import { checkCreation } from "../domain/token.ts";
import {
  type ApplicationsDomainSource,
  getOrRegisterApplication,
} from "./registration.ts";
import type { ApplicationRepository } from "./repository.ts";
import { issueToken } from "./token.ts";

function createToken(
  repository: ApplicationRepository,
  domains: ApplicationsDomainSource,
  name: ApplicationName,
  allowCreate: boolean,
  operationKey: OperationKey,
) {
  return repository.transaction(name, (tx) => {
    const failure = checkCreation(
      tx.current,
      tx.tokenOperation(operationKey),
      allowCreate,
    );
    if (failure) return failure;

    const result = getOrRegisterApplication(tx, name, domains, allowCreate);
    if ("error" in result) return result;

    const { application } = result;
    tx.recordTokenOperation(operationKey, {
      applicationId: application.id,
      operation: "create",
      generation: application.tokenGeneration,
      allowCreate,
    });
    return issueToken(tx, application);
  });
}

export { createToken };
