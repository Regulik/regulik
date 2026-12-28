import {
  initialTokenGeneration,
  type TokenGeneration,
} from "../../../../../packages/contracts/application.ts";
import { controlErrors } from "../../../../../packages/contracts/control-error.ts";

export function decideTokenIssuance(
  expectedGeneration: TokenGeneration,
  attempt: "first-attempt" | "after-uncertain-attempt",
  status: number,
  code: unknown,
): "accept" | "reject" | "confirmed-replay" | "recover" {
  if (status >= 200 && status < 300) return "accept";

  const completed = expectedGeneration === initialTokenGeneration
    ? controlErrors.creation_completed
    : controlErrors.rotation_completed;

  if (status === 409 && code === completed.code) return "confirmed-replay";
  if (status >= 500 || attempt === "after-uncertain-attempt") return "recover";

  return "reject";
}

export function resolveTokenRecovery(
  expectedGeneration: TokenGeneration,
  currentGeneration: TokenGeneration | undefined,
): "secret-lost" | "unconfirmed" {
  if (
    currentGeneration === undefined || currentGeneration === expectedGeneration
  ) {
    return "unconfirmed";
  }

  return "secret-lost";
}
