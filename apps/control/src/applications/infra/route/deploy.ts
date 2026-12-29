import * as docs from "../../../../../../packages/api/control.ts";
import type { SessionEnv } from "../../../shared/infra/route/session.ts";
import type { Hono } from "hono";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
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
  apps: Pick<ApplicationService, "deploy" | "deployWithToken" | "authenticate">,
): void {
  api.post(
    "/v1/deploy",
    docs.deployWithToken,
    authenticate(apps),
    requireContentType("application/javascript"),
    releaseHeaders,
    receiveBundle,
    async (c) => {
      const failure = await apps.deployWithToken(
        c.get("deployApplication"),
        c.get("deployCredential"),
        {
          artifact: c.get("artifact"),
          compatibilityDate: c.req.valid("header")["X-Compatibility-Date"],
        },
      );
      if (failure) return errorResponse(failure.error);

      return errorResponse({
        kind: "publication_unavailable",
        application: c.get("deployApplication"),
      });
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
        },
      );
      if ("error" in result) return errorResponse(result.error);

      return errorResponse({
        kind: "publication_unavailable",
        application: result.application,
      });
    },
  );
}
