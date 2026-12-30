import { validator } from "hono-openapi";
import * as v from "valibot";
import { routeManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import * as docs from "../../../../../../packages/api/control.ts";
import type { SessionEnv } from "../../../shared/infra/route/session.ts";
import type { Hono } from "hono";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
import { deploymentResponse } from "./deployment-response.ts";
import {
  applicationParam,
  createQuery,
} from "./middleware/application-name.ts";
import { authenticate } from "./middleware/authenticate.ts";
import { receiveBundle } from "./middleware/bundle.ts";
import { requireContentType } from "./middleware/content-type.ts";
import { releaseHeaders } from "./middleware/release-parameters.ts";

export function deployRoutes(
  api: Hono<SessionEnv>,
  apps: Pick<
    ApplicationService,
    "deploy" | "deployWithToken" | "authenticate" | "releaseStatus"
  >,
): void {
  api.get(
    "/v1/releases/:id",
    docs.releaseStatusRoute,
    authenticate(apps),
    validator(
      "param",
      v.object({ id: routeManifest.entries.releaseId }),
      (result) => result.success ? undefined : errorResponse("invalid-request"),
    ),
    (c) => {
      const release = apps.releaseStatus(
        c.get("deployApplication"),
        c.req.valid("param").id,
      );
      if (!release) return errorResponse("release_not_found");

      c.header("Cache-Control", "no-store");
      return c.json(release);
    },
  );

  api.post(
    "/v1/deploy",
    docs.deployWithToken,
    authenticate(apps),
    requireContentType("application/javascript"),
    releaseHeaders,
    receiveBundle,
    async (c) => {
      const application = c.get("deployApplication");
      const result = await apps.deployWithToken(
        application,
        c.get("deployCredential"),
        {
          artifact: c.get("artifact"),
          compatibilityDate: c.req.valid("header")["X-Compatibility-Date"],
          key: c.req.valid("header")["Idempotency-Key"],
        },
      );
      if ("error" in result) return errorResponse(result.error);

      return deploymentResponse(
        application,
        result,
        result.changed ? 201 : 200,
      );
    },
  );

  api.post(
    "/v1/apps/:name/deploy",
    docs.deployApplication,
    applicationParam,
    createQuery,
    requireContentType("application/javascript"),
    releaseHeaders,
    receiveBundle,
    async (c) => {
      const result = await apps.deploy(
        c.req.valid("param").name,
        c.req.valid("query").create ?? false,
        c.get("sessionCheck"),
        {
          artifact: c.get("artifact"),
          compatibilityDate: c.req.valid("header")["X-Compatibility-Date"],
          key: c.req.valid("header")["Idempotency-Key"],
        },
      );
      if ("error" in result) return errorResponse(result.error);

      return deploymentResponse(
        result.application,
        result,
        result.changed ? 201 : 200,
      );
    },
  );
}
