import type { SessionCheck } from "../../service/session.ts";
import type { MiddlewareHandler } from "hono";
import { defineMiddleware } from "hono/handler";
import { isOriginAllowed, type OriginUrl } from "../../domain/origin.ts";
import { errorResponse } from "./error-response.ts";

export interface SessionGuard {
  controlOriginUrl(): OriginUrl | undefined;
  authenticateSession(request: Request): Promise<SessionCheck | undefined>;
}

type OriginGuard = Pick<SessionGuard, "controlOriginUrl">;

function isForeignRequest(request: Request, guard: OriginGuard): boolean {
  const expected = guard.controlOriginUrl();

  // Before installation there are no sessions to protect.
  if (!expected) return false;

  return !isOriginAllowed(
    request.method,
    request.headers.get("origin"),
    expected,
  );
}

// For cookie routes that must work without a valid session, such as sign-out.
export function requireControlOrigin(guard: OriginGuard): MiddlewareHandler {
  return defineMiddleware(async (c, next) => {
    if (isForeignRequest(c.req.raw, guard)) return errorResponse("forbidden");

    return await next();
  });
}

export type SessionEnv = { Variables: { sessionCheck: SessionCheck } };

export function requireSession(
  guard: SessionGuard,
): MiddlewareHandler<SessionEnv> {
  return defineMiddleware<SessionEnv>(async (c, next) => {
    c.header("Cache-Control", "no-store");

    if (isForeignRequest(c.req.raw, guard)) return errorResponse("forbidden");
    const session = await guard.authenticateSession(c.req.raw);
    if (!session) return errorResponse("unauthorized");

    c.set("sessionCheck", session);

    return await next();
  });
}
