import { bodyLimit } from "hono/body-limit";
import { defineMiddleware } from "hono/handler";
import { validator } from "hono-openapi";
import * as v from "valibot";
import { routeManifest } from "../../../../../../../packages/contracts/route-manifest.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

// A valid manifest is under 1 KiB.
const maxManifestBodyBytes = 16 * 1024;

export const limitManifestBody = bodyLimit({
  maxSize: maxManifestBodyBytes,
  onError: () => errorResponse("payload-too-large"),
});

// Legacy internal clients send JSON as text. Cache the parse so stream errors
// are still distinguishable from syntax errors before Hono validates the body.
export const readManifest = defineMiddleware(async (c, next) => {
  if (c.req.method !== "POST") return await next();
  if (c.req.header("content-type")?.split(";")[0] !== "application/json") {
    const headers = new Headers(c.req.raw.headers);
    headers.set("content-type", "application/json");
    c.req.raw = new Request(c.req.raw, { headers });
  }
  try {
    await c.req.json();
  } catch (error) {
    if (error instanceof SyntaxError) return errorResponse("invalid-request");
    throw error;
  }
  return await next();
});

export const routeManifestJson = validator(
  "json",
  v.pipe(routeManifest, v.metadata({ ref: "RouteManifest" })),
  (result) => {
    return result.success ? undefined : errorResponse("invalid-route-input");
  },
);
