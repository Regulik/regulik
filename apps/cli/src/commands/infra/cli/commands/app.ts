import { appFailure, formatAppList, formatAppStatus } from "../app-output.ts";
import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import {
  type Dependencies,
  type GlobalOptions,
  help,
  operatorContext,
  requireApplicationName,
} from "../context.ts";
import { tokenCommand } from "./token.ts";

function appCommand(deps: Dependencies) {
  return new CliCommand<GlobalOptions>()
    .description("Inspect applications and manage deploy tokens.")
    .action(help)
    .command("list", "List registered applications, URLs and revisions.")
    .example("List applications", "ruli app list --json")
    .action(async (options) => {
      const { client, output } = operatorContext(deps, options);

      output.reportResponse(
        await client.list(),
        formatAppList,
        appFailure(),
      );
    })
    .command(
      "status <name:string>",
      "Show the application URL, status and active release.",
    )
    .example("Check an application", "ruli app status demo")
    .action(async (options, value) => {
      const name = requireApplicationName(value);
      const { client, output } = operatorContext(deps, options);

      output.reportResponse(
        await client.status(name),
        formatAppStatus,
        appFailure(name),
      );
    })
    .command("token", tokenCommand(deps)).reset();
}

export { appCommand };
