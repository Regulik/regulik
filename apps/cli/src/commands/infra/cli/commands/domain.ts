import type { InstallationView } from "../../../../../../../packages/contracts/installation.ts";
import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import {
  checkPositional,
  type Dependencies,
  type GlobalOptions,
  help,
  operatorContext,
} from "../context.ts";
import {
  domainFailure,
  formatDomainAppsUpdated,
  formatDomainOriginUpdated,
  formatDomainStatus,
} from "../domain-output.ts";
import type { ControlClient } from "../../control-api/client.ts";
import type { Reply } from "../../control-api/request.ts";
import { createOutput } from "../output.ts";

async function updateDomainField(
  client: ControlClient,
  field: "origin" | "apps",
  value: string | undefined,
): Promise<{ reply: Reply<InstallationView>; previous?: InstallationView }> {
  const current = await client.installation();
  if (!current.ok || value === undefined) return { reply: current };

  const view = current.data;

  const reply = await client.updateInstallation({
    ...(field === "origin"
      ? { controlOrigin: value }
      : { applicationsDomain: value }),
    revision: view.revision,
  });

  return { reply, previous: view };
}

export function domainCommand(
  deps: Dependencies,
): CliCommand<GlobalOptions> {
  return new CliCommand<GlobalOptions>()
    .description(
      "Show or change the admin panel origin and applications domain.",
    )
    .action(help)
    .command(
      "origin [origin:string]",
      "Show or change admin origin (host or host:port, without scheme).",
    )
    .example(
      "Change the admin origin",
      "ruli domain origin admin.example.com",
    )
    .action(async (options, origin) => {
      try {
        checkPositional(origin);
        const { client, output } = operatorContext(deps, options);
        const { reply, previous } = await updateDomainField(
          client,
          "origin",
          origin,
        );

        output.reportResponse(
          reply,
          previous
            ? (data, terminal) =>
              formatDomainOriginUpdated(data, terminal, previous.controlOrigin)
            : formatDomainStatus,
          domainFailure("origin"),
        );
      } catch (error) {
        createOutput(!!options.json).fail(
          error instanceof Error ? error.message : "Domain request failed",
        );
      }
    })
    .command(
      "apps [domain:string]",
      "Show or change the applications domain zone (applicationsDomain).",
    )
    .example(
      "Use a separate domain for applications",
      "ruli domain apps example-apps.net",
    )
    .action(async (options, domain) => {
      try {
        checkPositional(domain);
        const { client, output } = operatorContext(deps, options);
        const { reply, previous } = await updateDomainField(
          client,
          "apps",
          domain,
        );

        output.reportResponse(
          reply,
          previous ? formatDomainAppsUpdated : formatDomainStatus,
          domainFailure("apps"),
        );
      } catch (error) {
        createOutput(!!options.json).fail(
          error instanceof Error ? error.message : "Domain request failed",
        );
      }
    }).reset();
}
