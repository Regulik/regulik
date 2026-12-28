import type { MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

export function requireContentType(expected: string): MiddlewareHandler {
  return defineMiddleware(async (c, next) => {
    if (c.req.method !== "POST") return await next();

    const contentType = c.req.header("Content-Type");
    const mediaType = contentType?.split(";", 1)[0]?.trim().toLowerCase();
    if (mediaType !== expected) {
      return errorResponse("unsupported_format");
    }

    return await next();
  });
}
