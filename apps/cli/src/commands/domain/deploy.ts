import { isOrigin } from "../../shared/domain/origin.ts";
import type { ApplicationName } from "../../../../../packages/contracts/application.ts";
import { parseApplicationName } from "./application.ts";

interface DeployInput {
  nameOrFile?: string | undefined;
  file?: string | undefined;
  token?: string | undefined;
  base?: string | undefined;
  create?: boolean | undefined;
}

type DeployMode =
  | { kind: "operator"; name: ApplicationName; file: string | undefined }
  | { kind: "token"; token: string; base: string; file: string | undefined }
  | {
    error:
      | "invalid_name"
      | "invalid_token"
      | "token_arguments"
      | "invalid_origin";
  };

export function resolveDeployMode(
  { nameOrFile, file, token, base, create }: DeployInput,
): DeployMode {
  if (token === undefined) {
    const name = parseApplicationName(nameOrFile);
    if (!name) return { error: "invalid_name" };

    return { kind: "operator", name, file };
  }

  if (!/^[A-Za-z0-9_-]+$/.test(token)) return { error: "invalid_token" };
  if (file !== undefined || create) return { error: "token_arguments" };
  if (!base || !isOrigin(base)) return { error: "invalid_origin" };

  return { kind: "token", token, base, file: nameOrFile };
}
