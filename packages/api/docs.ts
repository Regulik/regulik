import { Hono } from "hono";
import { openAPIRouteHandler } from "hono-openapi";
import { randomBytes } from "node:crypto";
import { server } from "../../apps/control/src/server.ts";
import { openDatabase } from "../../apps/control/src/shared/infra/persistence/database.ts";
import internal from "../../apps/gateway/src/internal.ts";
import * as gateway from "./gateway.ts";
import * as control from "./control.ts";

export async function documentationApp(): Promise<Hono> {
  // Register the real routes without accessing an operator's database or credentials.
  const db = openDatabase(":memory:");
  using _connection = { [Symbol.dispose]: () => db.$client.close() };
  const api = await server(db, {
    // Documentation requests never store a bundle.
    artifactsDirectory: "/dev/null/artifacts",
    gatewayUrl: "http://127.0.0.1:1",
    routesDirectory: "/dev/null/routes",
    initialDomains: {
      origin: "control.example.com",
      domain: "apps.example.com",
    },
    secret: randomBytes(32).toString("hex"),
    bootstrap: () => ({
      email: "operator@example.com",
      password: randomBytes(24).toString("hex"),
    }),
  });

  // Only these two endpoints are mounted on the local documentation server.
  const docs = new Hono();
  docs.get(
    "/control/openapi",
    openAPIRouteHandler(api, { documentation: control.documentation }),
  );
  docs.get(
    "/gateway/openapi",
    openAPIRouteHandler(internal, { documentation: gateway.documentation }),
  );
  return docs;
}
