import * as docs from "../../../../../../packages/api/control.ts";
import type { Hono } from "hono";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ApplicationService } from "../../service/application-service.ts";
import { applicationParam } from "./middleware/application-name.ts";

export function readRoutes(
  api: Hono,
  apps: Pick<ApplicationService, "list" | "get">,
): void {
  api.get("/v1/apps", docs.listApplications, (c) => c.json(apps.list()));

  api.get(
    "/v1/apps/:name",
    docs.getApplication,
    applicationParam,
    (c) => {
      const application = apps.get(c.req.valid("param").name);
      return application ? c.json(application) : errorResponse("not_found");
    },
  );
}
