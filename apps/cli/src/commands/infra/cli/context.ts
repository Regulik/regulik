import type { ReadBundle } from "../../../deployments/service/bundle.ts";
import type { ApplicationName } from "../../../../../../packages/contracts/application.ts";
import type { profile } from "../../../hosts/service/profile.ts";
import { parseApplicationName } from "../../domain/application.ts";
import { controlClient } from "../control-api/client.ts";
import { createOutput } from "./output.ts";
import type { Installer } from "../../../server/service/install.ts";

export interface Dependencies {
  installer: Installer;
  profile: () => ReturnType<typeof profile>;
  bundle: ReadBundle;
}

export type GlobalOptions = { json?: true | undefined };

// Cliffy can parse unknown options as optional positional arguments.
export function checkPositional(value: string | undefined): void {
  if (value?.startsWith("--")) {
    throw new Error(`Unknown option "${value.split("=")[0]}"`);
  }
}

export function help(this: { showHelp(): void }): void {
  this.showHelp();
}

export function isInteractive(): boolean {
  return !Deno.env.get("CI") && Deno.stdin.isTerminal();
}

export function requireApplicationName(
  value: string,
): ApplicationName {
  const name = parseApplicationName(value);
  if (!name) throw new Error("Invalid application name");

  return name;
}

function operatorContext(deps: Dependencies, options: GlobalOptions) {
  const host = deps.profile().select();
  const client = controlClient(host.base, {
    Cookie: host.session(),
    Origin: host.base,
  });

  return { client, host, output: createOutput(!!options.json) };
}

export { operatorContext };
