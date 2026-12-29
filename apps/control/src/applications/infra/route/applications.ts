import type { Hono } from "hono";
import type { ApplicationService } from "../../service/application-service.ts";

import { deployRoutes } from "./deploy.ts";
import { createTokenRoute } from "./create-token.ts";
import { rotateTokenRoute } from "./rotate-token.ts";
import { readRoutes } from "./read.ts";
import { reconcileRoute } from "./reconcile.ts";
import {
  requireSession,
  type SessionGuard,
} from "../../../shared/infra/route/session.ts";

export function applicationRoutes(
  api: Hono,
  apps: ApplicationService,
  session: SessionGuard,
): void {
  const authenticated = api.use("/v1/apps/*", requireSession(session));

  readRoutes(api, apps);
  deployRoutes(authenticated, apps);
  createTokenRoute(api, apps);
  rotateTokenRoute(api, apps);
  reconcileRoute(api, apps);
}
