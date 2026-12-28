import {
  type InstallationSeed,
  parseInstallationSeed,
} from "../domain/installation.ts";
import type { InstallationService } from "../service/installation.ts";
import type { SetupInstallationError } from "../service/setup.ts";

type StartupError =
  | SetupInstallationError
  | "incomplete"
  | "invalid_origin"
  | "invalid_domain";

const messages: Record<StartupError, string> = {
  overlap: "Control hostname overlaps application domain",
  application_hostname_conflict:
    "Control hostname belongs to an existing application",
  incomplete: "Provide both control-origin and apps-domain files or neither",
  invalid_origin: "Invalid initial installation settings",
  invalid_domain: "Invalid initial installation settings",
};

export function requireInitialSetup(
  installation: Pick<InstallationService, "setup">,
  input: InstallationSeed,
): void {
  const parsed = parseInstallationSeed(input);
  if ("error" in parsed) throw new Error(messages[parsed.error]);

  const result = installation.setup(parsed.seed);
  if ("error" in result) throw new Error(messages[result.error]);
}
