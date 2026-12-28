import * as docs from "../../../packages/api/gateway.ts";
import { Hono } from "hono";
import { releaseRoutes } from "./releases/infra/route/releases.ts";
import { WorkerReleaseProbe } from "./releases/infra/workerd/probe.ts";
import { ReleaseService } from "./releases/service/release-service.ts";
import type { Bindings } from "./shared/infra/workerd/bindings.ts";
import { RouteStore } from "./shared/infra/workerd/route-store.ts";
import {
  errorResponse,
  unexpectedError,
} from "./shared/infra/route/error-response.ts";

const app = new Hono<{ Bindings: Bindings }>();

app.get("/_internal/health", docs.health, (c) => c.text("OK"));
releaseRoutes(app, (env) =>
  new ReleaseService(
    new RouteStore(env.routes),
    WorkerReleaseProbe.fromBindings(env),
  ));

app.notFound(() => errorResponse("endpoint-not-found"));
app.onError(unexpectedError);

export default app;
