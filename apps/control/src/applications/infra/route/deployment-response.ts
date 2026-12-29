import type { ApplicationView } from "../../../../../../packages/contracts/application.ts";
import type { DeploymentResult } from "../../../../../../packages/contracts/deployment.ts";
import type { Outcome } from "../../service/submit-release.ts";

export function deploymentResponse(
  application: ApplicationView,
  { releaseId, revision, status, detail }: Outcome,
  appliedStatus: 200 | 201,
): Response {
  const body: DeploymentResult = {
    application: application.name,
    releaseId,
    revision,
    status,
    url: application.url,
    ...(detail === undefined ? {} : { detail }),
  };

  return Response.json(body, {
    status: status === "applied" ? appliedStatus : 202,
    headers: { "Cache-Control": "no-store" },
  });
}
