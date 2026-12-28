import * as docs from "../../../../../../packages/api/control.ts";
import type { Hono } from "hono";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
import {
  applicationParam,
  createQuery,
} from "./middleware/application-name.ts";
import { createHeaders } from "./middleware/operation-key.ts";

export function createTokenRoute(
  api: Hono,
  apps: Pick<ApplicationService, "createToken">,
): void {
  api.post(
    "/v1/apps/:name/token",
    docs.createToken,
    applicationParam,
    createHeaders,
    createQuery,
    (c) => {
      const result = apps.createToken(
        c.req.valid("param").name,
        c.req.valid("query").create ?? false,
        c.req.valid("header")["Idempotency-Key"],
      );
      if ("error" in result) return errorResponse(result.error);

      return c.json(result, 201);
    },
  );
}
