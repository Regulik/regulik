import * as docs from "../../../../../../packages/api/control.ts";
import type { Hono } from "hono";
import { validator } from "hono-openapi";
import * as v from "valibot";
import { applicationName } from "../../../../../../packages/contracts/application.ts";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
import { applicationParam } from "./middleware/application-name.ts";
import { rotateHeaders } from "./middleware/operation-key.ts";

export function rotateTokenRoute(
  api: Hono,
  apps: Pick<ApplicationService, "rotateToken" | "get">,
): void {
  api.post(
    "/v1/apps/:name/token/rotate",
    docs.rotateToken,
    applicationParam,
    validator("header", rotateHeaders, (result, c) => {
      if (result.success) return;
      if (
        result.error.some((issue) =>
          issue.path?.[0] && typeof issue.path[0] === "object" &&
          issue.path[0].key === "Idempotency-Key"
        )
      ) return errorResponse("invalid_token_key");
      const name = v.parse(applicationName, c.req.param("name"));
      return errorResponse(
        apps.get(name) ? "generation_required" : "not_found",
      );
    }, { options: { typeMode: "output" } }),
    (c) => {
      const generation = c.req.valid("header")["X-Token-Generation"];
      const result = apps.rotateToken(
        c.req.valid("param").name,
        generation,
        c.req.valid("header")["Idempotency-Key"],
      );
      if ("error" in result) return errorResponse(result.error);

      return c.json(result, 200);
    },
  );
}
