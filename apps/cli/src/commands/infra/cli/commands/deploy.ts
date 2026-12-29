import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import * as v from "valibot";
import {
  compatibilityDate,
  latestCompatibilityDate,
} from "../../../../../../../packages/contracts/route-manifest.ts";
import {
  checkPositional,
  type Dependencies,
  type GlobalOptions,
  isInteractive,
  operatorContext,
} from "../context.ts";
import { resolveDeployMode } from "../../../domain/deploy.ts";
import { resolveRegistrationMode } from "../../../domain/registration.ts";
import { controlClient } from "../../control-api/client.ts";
import { appFailure } from "../app-output.ts";
import { newOperationKey } from "../operation-key.ts";
import { failIfPending } from "../pending.ts";
import {
  formatDeployment,
  reportBundleFailure,
  tokenDeployFailure,
} from "../deploy-output.ts";
import { createOutput } from "../output.ts";
import { resolveRegistration } from "../registration.ts";

const errors = {
  invalid_name: "Invalid application name",
  invalid_token: "Invalid TINY_CLOUD_DEPLOY_TOKEN",
  token_arguments: "Token mode expects deploy [file]",
  invalid_origin: "Expected an HTTPS origin without a path",
};

function deployCommand(deps: Dependencies) {
  return new CliCommand<GlobalOptions>()
    .description(
      "With an operator session, specify the application name. With TINY_CLOUD_DEPLOY_TOKEN and TINY_CLOUD_URL, pass only the optional file. Defaults to dist/worker.js in the Git root.",
    )
    .option(
      "--create",
      "Register a missing application without prompting in operator mode.",
    )
    .option(
      "--compatibility-date <date:string>",
      "Workers runtime compatibility date. Defaults to " +
        latestCompatibilityDate + ".",
    )
    .example("Operator session", "ruli deploy demo ./dist/worker.js --create")
    .example("Deploy token", "ruli deploy ./dist/worker.js")
    .action(async (options, nameOrFile?: string, file?: string) => {
      checkPositional(nameOrFile);
      checkPositional(file);

      const token = Deno.env.get("TINY_CLOUD_DEPLOY_TOKEN");
      const mode = resolveDeployMode({
        ...options,
        nameOrFile,
        file,
        token,
        base: token === undefined ? undefined : Deno.env.get("TINY_CLOUD_URL"),
      });
      const output = createOutput(!!options.json);
      if ("error" in mode) return output.fail(errors[mode.error]);

      const bytes = deps.bundle(mode.file);
      if ("error" in bytes) {
        return reportBundleFailure(
          output,
          bytes,
          options,
          mode.kind === "operator" ? mode.name : undefined,
        );
      }

      const date = v.safeParse(
        compatibilityDate,
        options.compatibilityDate ?? latestCompatibilityDate,
      );
      if (!date.success) return output.fail("Unsupported compatibility date");

      try {
        if (mode.kind === "token") {
          const client = controlClient(mode.base, {
            Authorization: "Bearer " + mode.token,
          });

          const reply = await client.deployWithToken(
            date.output,
            bytes,
            newOperationKey(),
          );
          output.reportResponse(reply, formatDeployment, tokenDeployFailure);

          return failIfPending(reply);
        }

        const { client } = operatorContext(deps, options);
        const registration = resolveRegistrationMode(options, isInteractive());
        const result = await resolveRegistration(
          client,
          mode.name,
          registration,
        );
        const failure = appFailure(mode.name);
        if ("error" in result) {
          return output.reportResponse(result.error, undefined, failure);
        }

        const reply = await client.deploy(
          mode.name,
          result.shouldCreateApp,
          date.output,
          bytes,
          newOperationKey(),
        );
        output.reportResponse(reply, formatDeployment, failure);
        failIfPending(reply);
      } catch (error) {
        output.fail(
          error instanceof Error ? error.message : "Deployment failed",
        );
      }
    });
}

export { deployCommand };
