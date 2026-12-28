import type {
  Application,
  TokenGeneration,
} from "../../../../../packages/contracts/application.ts";

export interface CurrentApplication {
  application: Application;
  hasToken: boolean;
}

export interface TokenOperation {
  applicationId: Application["id"];
  operation: "create" | "rotate";
  generation: TokenGeneration;
  allowCreate: boolean;
}

export function checkCreation(
  current: CurrentApplication | undefined,
  previous: TokenOperation | undefined,
  allowCreate: boolean,
):
  | { error: "creation_completed" | "token_key_conflict" | "token_exists" }
  | undefined {
  if (previous) {
    const replay = previous.operation === "create" &&
      previous.applicationId === current?.application.id &&
      previous.allowCreate === allowCreate;
    return { error: replay ? "creation_completed" : "token_key_conflict" };
  }

  if (current?.hasToken) return { error: "token_exists" };
  return undefined;
}

export function decideRotation(
  current: CurrentApplication | undefined,
  previous: TokenOperation | undefined,
  expectedGeneration: TokenGeneration,
): { application: Application } | {
  error:
    | "rotation_completed"
    | "token_key_conflict"
    | "not_found"
    | "token_missing"
    | "generation_conflict";
} {
  if (previous) {
    const replay = previous.operation === "rotate" &&
      previous.applicationId === current?.application.id &&
      previous.generation === expectedGeneration;
    return { error: replay ? "rotation_completed" : "token_key_conflict" };
  }

  if (!current) return { error: "not_found" };
  if (!current.hasToken) return { error: "token_missing" };
  if (expectedGeneration !== current.application.tokenGeneration) {
    return { error: "generation_conflict" };
  }

  return { application: current.application };
}
