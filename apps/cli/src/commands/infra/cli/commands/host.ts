import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import { type Dependencies, type GlobalOptions, help } from "../context.ts";
import { reportHostResult } from "../host-output.ts";
import { createOutput } from "../output.ts";

function hostCommand(deps: Dependencies) {
  return new CliCommand<GlobalOptions>()
    .description("Manage local control plane profiles.")
    .action(help)
    .command(
      "add <name:string>",
      "Save a host profile. The first host becomes active.",
    )
    .option(
      "--url <origin:string>",
      "HTTPS origin without a path or trailing slash.",
      { required: true },
    )
    .example(
      "Add a host",
      "ruli host add pilot --url https://deploy.example.com",
    )
    .action((options, name) => {
      const result = deps.profile().manage("add", name, options.url);

      reportHostResult(createOutput(!!options.json), result);
    })
    .command("list", "List saved hosts and show which one is active.")
    .example("List profiles", "ruli host list --json")
    .action((options) => {
      const result = deps.profile().manage("list");

      reportHostResult(createOutput(!!options.json), result);
    })
    .command(
      "use <name:string>",
      "Set the active host for subsequent commands.",
    )
    .example("Select a profile", "ruli host use pilot")
    .action((options, name) => {
      const result = deps.profile().manage("use", name);

      reportHostResult(createOutput(!!options.json), result);
    }).reset();
}

export { hostCommand };
