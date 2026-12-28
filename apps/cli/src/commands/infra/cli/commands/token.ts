import type { Issued } from "../../control-api/responses.ts";
import {
  appFailure,
  formatTokenCreated,
  formatTokenRotated,
} from "../app-output.ts";
import { Command as CliCommand } from "jsr:@cliffy/command@1.3.1";
import {
  type Dependencies,
  type GlobalOptions,
  help,
  isInteractive,
  operatorContext,
  requireApplicationName,
} from "../context.ts";
import { generate as uuidv7 } from "jsr:@std/uuid@1.1.2/v7";
import * as v from "valibot";
import { Confirm } from "jsr:@cliffy/prompt@1.3.1";
import type { ControlClient } from "../../control-api/client.ts";
import type { Reply, RetryResult } from "../../control-api/request.ts";
import {
  decideTokenIssuance,
  resolveTokenRecovery,
} from "../../../domain/token.ts";
import {
  type Registration,
  resolveRegistrationMode,
} from "../../../domain/registration.ts";
import { resolveRegistration } from "../registration.ts";
import {
  type ApplicationName,
  initialTokenGeneration,
  operationKey,
  type TokenGeneration,
} from "../../../../../../../packages/contracts/application.ts";

function tokenCommand(deps: Dependencies) {
  return new CliCommand<GlobalOptions>()
    .description(
      "Manage application deploy tokens. Save the token when it is displayed.",
    )
    .action(help)
    .command(
      "create <name:string>",
      "Issue the first deploy token. An existing token is never replaced.",
    )
    .option("--create", "Register a missing application without prompting.")
    .example(
      "Register and issue a token",
      "ruli app token create demo --create",
    )
    .action(async (options, value) => {
      const name = requireApplicationName(value);
      const registration = resolveRegistrationMode(options, isInteractive());
      const { client, output } = operatorContext(deps, options);

      output.reportResponse(
        await createToken(client, name, registration),
        formatTokenCreated,
        appFailure(name),
      );
    })
    .command(
      "rotate <name:string>",
      "Issue a new token for an existing application and revoke the old token immediately.",
    )
    .example("Rotate a token", "ruli app token rotate demo --json")
    .action(async (options, value) => {
      const name = requireApplicationName(value);
      const { client, host, output } = operatorContext(deps, options);
      const confirm = isInteractive() && !options.json;

      output.reportResponse(
        await rotateToken(client, name, host.base, confirm),
        formatTokenRotated,
        appFailure(name),
      );
    }).reset();
}

export { tokenCommand };

async function fetchTokenGeneration(
  client: ControlClient,
  name: ApplicationName,
) {
  const status = await client.status(name);
  if (!status.ok) return { error: status };

  return { generation: status.data.tokenGeneration };
}

async function handleTokenIssuance(
  pending: Promise<RetryResult<Issued>>,
  client: ControlClient,
  name: ApplicationName,
  expectedGeneration: TokenGeneration,
): Promise<Reply<Issued>> {
  const result = await pending.catch(() => undefined);
  if (result) {
    const { reply, kind } = result;
    const code = reply.error?.code;

    const decision = decideTokenIssuance(
      expectedGeneration,
      kind,
      reply.response.status,
      code,
    );
    if (decision !== "recover") return reply;
  }

  const status = await fetchTokenGeneration(client, name).catch(() =>
    undefined
  );

  switch (resolveTokenRecovery(expectedGeneration, status?.generation)) {
    case "secret-lost":
      throw new Error(
        `Token generation changed from ${expectedGeneration} to ${status?.generation}. This operation could not be confirmed. The secret cannot be recovered.`,
      );
    case "unconfirmed": {
      const login = status?.error?.response.status === 401 ||
          result?.reply.response.status === 401
        ? "Run ruli auth login, then run"
        : "Run";

      throw new Error(
        `Token issuance unconfirmed. ${login} ruli app status ${name} and check the token generation before trying again. Expected generation: ${expectedGeneration}.`,
      );
    }
  }
}

async function createToken(
  client: ControlClient,
  name: ApplicationName,
  registration: Registration,
): Promise<Reply<Issued>> {
  const result = await resolveRegistration(client, name, registration);
  if ("error" in result) return result.error;

  const key = v.parse(operationKey, uuidv7());
  return handleTokenIssuance(
    client.createToken(name, result.shouldCreateApp, key),
    client,
    name,
    initialTokenGeneration,
  );
}

async function confirmRotation(name: ApplicationName, base: string) {
  const confirmed = await Confirm.prompt({
    message:
      `Rotate the deploy token for ${name} at ${base}? This immediately revokes the current token.`,
    default: false,
  });
  if (!confirmed) throw new Error("Rotation cancelled");
}

async function rotateToken(
  client: ControlClient,
  name: ApplicationName,
  base: string,
  promptForConfirmation: boolean,
): Promise<Reply<Issued>> {
  const status = await fetchTokenGeneration(client, name);
  if (status.error) {
    if (status.error.response.status === 401) return status.error;
    throw new Error("Cannot read application status");
  }

  const { generation } = status;
  if (generation === 0) {
    throw new Error(
      "Create the first token with ruli app token create",
    );
  }

  if (promptForConfirmation) await confirmRotation(name, base);

  const key = v.parse(operationKey, uuidv7());
  return handleTokenIssuance(
    client.rotateToken(name, generation, key),
    client,
    name,
    generation,
  );
}
