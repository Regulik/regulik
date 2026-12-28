import * as docs from "../../../../../../packages/api/control.ts";
import { updateInstallationInput } from "../../../../../../packages/contracts/installation.ts";
import type { Hono } from "hono";
import { validator } from "hono-openapi";
import * as v from "valibot";
import { limitJsonBody } from "../../../shared/infra/route/body-limit.ts";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import {
  requireSession,
  type SessionGuard,
} from "../../../shared/infra/route/session.ts";
import {
  applicationsDomain,
  controlOrigin,
  installationViewOf,
} from "../../domain/installation.ts";
import type { InstallationService } from "../../service/installation.ts";

// The shared contract describes plain strings. Control narrows them to domain
// types, and the generated OpenAPI picks up the constraints.
const installationChange = v.strictObject({
  ...updateInstallationInput.entries,
  controlOrigin: v.optional(controlOrigin),
  applicationsDomain: v.optional(applicationsDomain),
});

// A well-typed but unusable domain has its own error. Anything else is malformed.
function isDomainRejection(
  input: unknown,
  issues: readonly { readonly path?: readonly unknown[] | undefined }[],
): boolean {
  const domainInput = v.object({ applicationsDomain: v.string() });
  const domainIssue = v.object({ key: v.literal("applicationsDomain") });

  return v.is(domainInput, input) &&
    issues.every((issue) => v.is(domainIssue, issue.path?.[0]));
}

export function installationRoutes(
  api: Hono,
  session: SessionGuard,
  installation: Pick<InstallationService, "current" | "update">,
): void {
  const authenticated = api.use("/v1/installation", requireSession(session));

  api.get("/v1/installation", docs.getInstallation, (c) => {
    const current = installation.current();
    if (!current) return errorResponse("unauthorized");

    return c.json(installationViewOf(current));
  });

  authenticated.patch(
    "/v1/installation",
    docs.updateInstallation,
    limitJsonBody,
    validator(
      "json",
      installationChange,
      (result) => {
        if (result.success) return;

        return errorResponse(
          isDomainRejection(result.data, result.error)
            ? "installation_domain_invalid"
            : "invalid-request",
        );
      },
      { options: { typeMode: "output" } },
    ),
    (c) => {
      const result = installation.update(
        c.req.valid("json"),
        c.get("sessionCheck"),
      );
      if ("error" in result) {
        switch (result.error) {
          case "overlap":
            return errorResponse("installation_domain_invalid");
          case "origin_conflict":
            return errorResponse("installation_origin_conflict");
          case "revision_conflict":
            return errorResponse("installation_revision_conflict");
          case "unauthorized":
          case "incomplete":
            return errorResponse("unauthorized");
        }
      }

      return c.json(installationViewOf(result.installation));
    },
  );
}
