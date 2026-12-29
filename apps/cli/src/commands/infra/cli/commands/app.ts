import { formatDeployment } from "../deploy-output.ts";
import { newOperationKey } from "../operation-key.ts";
import { failIfPending } from "../pending.ts";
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
    .command(
      "reconcile <name:string>",
      "Publish the saved deployment again and confirm it.",
    )
    .example("Finish a pending deployment", "ruli app reconcile demo")
    .action(async (options, value) => {
      const name = requireApplicationName(value);
      const { client, output } = operatorContext(deps, options);
      const reply = await client.reconcile(name, newOperationKey());

      output.reportResponse(reply, formatDeployment, appFailure(name));
      failIfPending(reply);
    })
    .command("token", tokenCommand(deps)).reset();
}

export { appCommand };
