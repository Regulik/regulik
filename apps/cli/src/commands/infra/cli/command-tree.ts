import { Command } from "jsr:@cliffy/command@1.3.1";
import { type Dependencies, help } from "./context.ts";
import { appCommand } from "./commands/app.ts";
import { authCommand } from "./commands/auth.ts";
import { deployCommand } from "./commands/deploy.ts";
import { serverCommand } from "./commands/server.ts";
import { hostCommand } from "./commands/host.ts";
import { domainCommand } from "./commands/domain.ts";
import { type BuildInfo, versionCommand } from "./commands/version.ts";

function commandTree(info: BuildInfo, deps: Dependencies) {
  return new Command().name("ruli").version(info.version)
    .description("Manage Regulik hosts, sessions and applications.")
    .globalOption("--json", "Print results as JSON.")
    .action(help)
    .command("server", serverCommand(deps))
    .command("host", hostCommand(deps))
    .command("auth", authCommand(deps))
    .command("domain", domainCommand(deps))
    .command("app", appCommand(deps))
    .command("deploy [name:string] [file:string]", deployCommand(deps))
    .command("version", versionCommand(info))
    .reset();
}

export { commandTree };
