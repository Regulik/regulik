import { Command } from "jsr:@cliffy/command@1.3.1";
import {
  type Dependencies,
  type GlobalOptions,
  help,
  isInteractive,
} from "../context.ts";
import {
  formatServerReady,
  ServerProgress,
  serverReady,
} from "../server-output.ts";
import { createOutput, terminal } from "../output.ts";

function serverCommand(deps: Dependencies) {
  return new Command<GlobalOptions>()
    .description("Manage the local Regulik server.")
    .action(help)
    .command("install", "Install and start Regulik on this Linux VM.")
    .option(
      "--config <path:string>",
      "Read installation settings from a JSON file.",
    )
    .option(
      "--non-interactive",
      "Fail instead of prompting for missing settings.",
    )
    .option(
      "--skip-firewall",
      "Skip UFW checks and changes. By default, allow TCP 80 and 443 in active UFW.",
    )
    .action(async (options) => {
      const output = createOutput(!!options.json);
      const result = await deps.installer.install({
        config: options.config,
        progress: options.json
          ? undefined
          : new ServerProgress(terminal(Deno.stderr)),
        skipFirewall: !!options.skipFirewall,
        interactive: !options.nonInteractive && isInteractive(),
      });
      if ("error" in result) return output.fail(result.error);

      output.print(serverReady(result.url), formatServerReady);
    }).reset();
}
export { serverCommand };
