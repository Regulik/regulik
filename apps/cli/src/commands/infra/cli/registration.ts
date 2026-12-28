import { Confirm } from "jsr:@cliffy/prompt@1.3.1";
import type { ApplicationName } from "../../../../../../packages/contracts/application.ts";
import {
  decideRegistration,
  type Registration,
} from "../../domain/registration.ts";
import type { ControlClient } from "../control-api/client.ts";
import type { FailedReply } from "../control-api/request.ts";

export async function resolveRegistration(
  client: ControlClient,
  name: ApplicationName,
  registration: Registration,
): Promise<{ shouldCreateApp: boolean } | { error: FailedReply }> {
  if (registration === "create") return { shouldCreateApp: true };

  const status = await client.status(name);
  if (!status.ok && status.response.status !== 404) {
    return { error: status };
  }

  const decision = decideRegistration(registration, status.ok);
  if (decision === "use-existing") return { shouldCreateApp: false };

  if (decision === "confirm") {
    const confirmed = await Confirm.prompt({
      message: "Register " + name + " as a new application?",
      default: false,
    });
    if (confirmed) return { shouldCreateApp: true };
  }

  throw new Error(name + " does not exist. Use --create to register it");
}
