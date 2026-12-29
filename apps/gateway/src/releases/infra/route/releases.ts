import * as docs from "../../../../../../packages/api/gateway.ts";
import type { Hono } from "hono";
import type { RouteManifest } from "../../../../../../packages/contracts/route-manifest.ts";
import type { Bindings } from "../../../shared/infra/workerd/bindings.ts";
import { errorResponse } from "../../../shared/infra/route/error-response.ts";
import type { ReleaseService } from "../../service/release-service.ts";
import {
  limitManifestBody,
  readManifest,
  routeManifestJson,
} from "./middleware/route-manifest.ts";

function releaseResponse(
  route: RouteManifest,
  result: Awaited<ReturnType<ReleaseService["confirm"]>>,
): Response {
  if (result.kind !== "healthy") {
    const detail = "detail" in result ? result.detail : undefined;
    return errorResponse(result.kind, detail);
  }

  const { applicationId, releaseId, revision } = route;
  return Response.json({ applicationId, releaseId, revision });
}

// Bindings arrive with each request, so the service is built from them.
export function releaseRoutes(
  app: Hono<{ Bindings: Bindings }>,
  releases: (env: Bindings) => ReleaseService,
): void {
  app.post(
    "/_internal/validate",
    docs.validate,
    limitManifestBody,
    readManifest,
    routeManifestJson,
    async (c) => {
      const route = c.req.valid("json");
      return releaseResponse(route, await releases(c.env).validate(route));
    },
  );

  app.post(
    "/_internal/confirm",
    docs.confirm,
    limitManifestBody,
    readManifest,
    routeManifestJson,
    async (c) => {
      const route = c.req.valid("json");
      return releaseResponse(route, await releases(c.env).confirm(route));
    },
  );
}
