import { Hono } from "hono";
import * as v from "valibot";
import { routeManifest } from "../../../packages/contracts/route-manifest.ts";
import { matchesPublished } from "./confirm-release/index.ts";
import type { Bindings } from "./runtime/index.ts";
import { errorResponse, unexpectedError } from "./error-response.ts";
import { probe } from "./validate-release/index.ts";

const app = new Hono<{ Bindings: Bindings }>();

app.get("/_internal/health", (c) => c.text("OK"));

for (const operation of ["validate", "confirm"] as const) {
  app.post("/_internal/" + operation, async (c) => {
    let body: unknown;

    try {
      body = await c.req.json();
    } catch (error) {
      if (error instanceof SyntaxError) return errorResponse("invalid-request");
      throw error;
    }

    const input = v.safeParse(routeManifest, body);
    if (!input.success) return errorResponse("invalid-route-input");

    const route = input.output;

    if (operation === "confirm") {
      const publication = await matchesPublished(c.env, route);

      if (publication !== "match") return errorResponse(publication);
    }

    const result = await probe(c.env, route, operation);

    if (result !== "healthy") return errorResponse(result);

    const { applicationId, releaseId, revision } = route;
    return c.json({ applicationId, releaseId, revision });
  });
}

app.notFound(() => errorResponse("endpoint-not-found"));
app.onError(unexpectedError);

export default app;
