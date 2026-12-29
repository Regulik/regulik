import * as docs from "../../../../../../packages/api/control.ts";
import type { Hono } from "hono";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
import { deploymentResponse } from "./deployment-response.ts";
import { createHeaders } from "./middleware/operation-key.ts";
import { applicationParam } from "./middleware/application-name.ts";

export function reconcileRoute(
  api: Hono,
  apps: Pick<ApplicationService, "reconcile">,
): void {
  api.post(
    "/v1/apps/:name/reconcile",
    docs.reconcile,
    applicationParam,
    createHeaders,
    async (c) => {
      const result = await apps.reconcile(
        c.req.valid("param").name,
        c.req.valid("header")["Idempotency-Key"],
      );
      if ("error" in result) return errorResponse(result.error);

      return deploymentResponse(result.application, result, 200);
    },
  );
}
