import type { MiddlewareHandler } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { defineMiddleware } from "hono/handler";
import * as v from "valibot";
import {
  type ApplicationView,
  deployToken,
} from "../../../../../../../packages/contracts/application.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";
import type { SessionCheck } from "../../../../shared/service/session.ts";
import type { ApplicationService } from "../../../service/application-service.ts";

type DeployEnv = {
  Variables: {
    deployApplication: ApplicationView;
    deployCredential: SessionCheck;
  };
};

export function authenticate(
  apps: Pick<ApplicationService, "authenticate">,
): MiddlewareHandler<DeployEnv> {
  const unauthorized = { message: () => errorResponse("unauthorized") };
  const bearer = bearerAuth<DeployEnv>({
    verifyToken: (token, c) => {
      const parsed = v.safeParse(deployToken, token);
      if (!parsed.success) return false;

      const application = apps.authenticate(parsed.output);
      if (!application) return false;

      c.set("deployApplication", application);
      c.set("deployCredential", {
        isActive: () => apps.authenticate(parsed.output) !== undefined,
      });
      return true;
    },
    noAuthenticationHeader: unauthorized,
    invalidAuthenticationHeader: unauthorized,
    invalidToken: unauthorized,
  });

  return defineMiddleware<DeployEnv>(async (c, next) => {
    if (c.req.method !== "POST") return await next();

    if (
      new URL(c.req.url).search ||
      c.req.header("X-Application-Name") !== undefined ||
      c.req.header("X-App-Name") !== undefined
    ) {
      return errorResponse("unexpected_parameters");
    }

    return await bearer(c, next);
  });
}
