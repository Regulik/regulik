import type {
  ApplicationName,
  OperationKey,
  TokenGeneration,
} from "../../../../../packages/contracts/application.ts";
import { decideRotation } from "../domain/token.ts";
import type { ApplicationRepository } from "./repository.ts";
import { issueToken } from "./token.ts";

function rotateToken(
  repository: ApplicationRepository,
  name: ApplicationName,
  expectedGeneration: TokenGeneration,
  operationKey: OperationKey,
) {
  return repository.transaction(name, (tx) => {
    const result = decideRotation(
      tx.current,
      tx.tokenOperation(operationKey),
      expectedGeneration,
    );
    if ("error" in result) return result;

    tx.recordTokenOperation(operationKey, {
      applicationId: result.application.id,
      operation: "rotate",
      generation: expectedGeneration,
      allowCreate: false,
    });
    return issueToken(tx, result.application);
  });
}

export { rotateToken };
