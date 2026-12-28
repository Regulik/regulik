import type { SessionCheck } from "../../../shared/service/session.ts";
import { betterAuth } from "better-auth";
import * as v from "valibot";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import {
  type ControlOrigin,
  originUrl,
} from "../../../shared/domain/origin.ts";
import {
  type AuthSecret,
  operatorCredentials,
  type SessionToken,
  sessionToken,
} from "../../domain/auth.ts";

interface AuthConfig {
  origin: ControlOrigin;
  secret: AuthSecret;
  bootstrap: () => { email: string; password: string };
}

function operatorAuth(
  db: Database,
  config: Pick<AuthConfig, "origin" | "secret">,
) {
  const { origin, secret } = config;
  const baseUrl = originUrl(origin);
  const auth = betterAuth({
    baseURL: baseUrl,
    secret,
    database: db.$client,
    user: {
      additionalFields: {
        role: { type: "string", required: false, input: true },
      },
    },
    emailAndPassword: { enabled: true, autoSignIn: false },
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: {
        secure: true,
        httpOnly: true,
        sameSite: "strict",
      },
    },
    rateLimit: { enabled: true, window: 60, max: 30 },
  });

  async function authenticateSession(
    request: Request,
  ): Promise<SessionCheck | undefined> {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user.role !== "admin") return undefined;

    const token = v.safeParse(sessionToken, session.session.token);
    return token.success ? new SqliteSessionCheck(db, token.output) : undefined;
  }

  return { auth, authenticateSession };
}

class SqliteSessionCheck implements SessionCheck {
  readonly #db: Database;
  readonly #token: SessionToken;

  constructor(db: Database, token: SessionToken) {
    this.#db = db;
    this.#token = token;
  }

  isActive(): boolean {
    return this.#db.$client.prepare(`
      SELECT 1 FROM "session" s JOIN "user" u ON u.id = s.userId
      WHERE s.token = ? AND u.role = 'admin'
        AND julianday(s.expiresAt) > julianday('now')
    `).get(this.#token) !== undefined;
  }
}

type OperatorAuth = ReturnType<typeof operatorAuth>["auth"];

async function bootstrapOperator(
  db: Database,
  auth: OperatorAuth,
  credentials: AuthConfig["bootstrap"],
) {
  if (
    db.$client.prepare('SELECT 1 FROM "user" WHERE role = ?').get("admin")
  ) return;

  // v.parse would attach the rejected password to the thrown error.
  const parsed = v.safeParse(operatorCredentials, credentials());
  if (!parsed.success) throw new Error("Invalid operator credentials");

  await auth.api.signUpEmail({
    body: { name: "Operator", role: "admin", ...parsed.output },
  });
}

function revokeSessionToken(db: Database, token: SessionToken): void {
  db.$client.prepare('DELETE FROM "session" WHERE token = ?').run(token);
}

function revokeAllSessions(db: Database): void {
  db.$client.prepare('DELETE FROM "session"').run();
}

export {
  type AuthConfig,
  bootstrapOperator,
  type OperatorAuth,
  operatorAuth,
  revokeAllSessions,
  revokeSessionToken,
};
