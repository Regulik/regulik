import type { SessionCheck } from "../../../shared/service/session.ts";
import type { Database } from "../../../shared/infra/persistence/database.ts";
import type { ControlOrigin } from "../../../shared/domain/origin.ts";
import type { AuthSecret, SessionToken } from "../../domain/auth.ts";
import {
  type OperatorAuth,
  operatorAuth,
  revokeAllSessions,
  revokeSessionToken,
} from "./better-auth.ts";

// Before the first login anyone can name an origin, so the cache is bounded.
const maxCachedOrigins = 8;

// The Control origin is unknown until the first login and can change later,
// so auth instances are created per origin.
export class OperatorAuthProvider {
  readonly #db: Database;
  readonly #secret: AuthSecret;
  readonly #cache = new Map<ControlOrigin, ReturnType<typeof operatorAuth>>();

  constructor(db: Database, secret: AuthSecret) {
    this.#db = db;
    this.#secret = secret;
  }

  forOrigin(origin: ControlOrigin): OperatorAuth {
    return this.#entryFor(origin).auth;
  }

  async authenticateSession(
    origin: ControlOrigin | undefined,
    request: Request,
  ): Promise<SessionCheck | undefined> {
    if (origin === undefined) return undefined;

    return await this.#entryFor(origin).authenticateSession(request);
  }

  revokeSession(token: SessionToken): void {
    revokeSessionToken(this.#db, token);
  }

  revokeAllSessions(): void {
    revokeAllSessions(this.#db);
  }

  #entryFor(origin: ControlOrigin) {
    const cached = this.#cache.get(origin);
    if (cached) return cached;

    const created = operatorAuth(this.#db, { origin, secret: this.#secret });

    const oldest = this.#cache.keys().next().value;
    if (this.#cache.size >= maxCachedOrigins && oldest !== undefined) {
      this.#cache.delete(oldest);
    }
    this.#cache.set(origin, created);

    return created;
  }
}
