import * as docs from "../../../../../../packages/api/control.ts";
import type { Hono } from "hono";
import { limitJsonBody } from "../../../shared/infra/route/body-limit.ts";
import {
  requireControlOrigin,
  type SessionGuard,
} from "../../../shared/infra/route/session.ts";
import type { OperatorSessions } from "./operator-sessions.ts";

export function sessionRoutes(
  api: Hono,
  sessions: OperatorSessions,
  guard: Pick<SessionGuard, "controlOriginUrl">,
): void {
  const sameOrigin = requireControlOrigin(guard);

  api.post(
    "/api/auth/sign-in/email",
    docs.signIn,
    limitJsonBody,
    (c) => sessions.signIn(c.req.raw),
  );

  api.post(
    "/api/auth/sign-out",
    docs.signOut,
    sameOrigin,
    limitJsonBody,
    (c) => sessions.signOut(c.req.raw),
  );

  api.get(
    "/api/auth/get-session",
    docs.getSession,
    sameOrigin,
    (c) => sessions.getSession(c.req.raw),
  );
}
