import type { SessionCheck } from "../../../shared/service/session.ts";
import type { InstallationService } from "../../../installation/service/installation.ts";
import type { OriginUrl } from "../../../shared/domain/origin.ts";
import type { SessionGuard } from "../../../shared/infra/route/session.ts";
import type { OperatorAuthProvider } from "./auth-by-origin.ts";

export class ControlSessionGuard implements SessionGuard {
  readonly #installation: Pick<
    InstallationService,
    "current" | "controlOriginUrl"
  >;
  readonly #auth: Pick<OperatorAuthProvider, "authenticateSession">;

  constructor(
    installation: Pick<InstallationService, "current" | "controlOriginUrl">,
    auth: Pick<OperatorAuthProvider, "authenticateSession">,
  ) {
    this.#installation = installation;
    this.#auth = auth;
  }

  controlOriginUrl(): OriginUrl | undefined {
    return this.#installation.controlOriginUrl();
  }

  authenticateSession(request: Request): Promise<SessionCheck | undefined> {
    return this.#auth.authenticateSession(
      this.#installation.current()?.controlOrigin,
      request,
    );
  }
}
