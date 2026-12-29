import type { DeploymentResult } from "../../../../../../packages/contracts/deployment.ts";
import type { Reply } from "../control-api/request.ts";

// CI must not take an unconfirmed deployment for a successful one.
export function failIfPending(reply: Reply<DeploymentResult>): void {
  if (reply.ok && reply.data.status === "pending") Deno.exitCode = 1;
}
