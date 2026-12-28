import type { SessionCheck } from "../../shared/service/session.ts";
import type { InstallationView } from "../../../../../packages/contracts/installation.ts";
import type { ApplicationRepository } from "../../applications/service/repository.ts";
import {
  type ApplicationsDomain,
  type ControlOrigin,
  decideSignInOrigin,
  type InitialDomains,
  type Installation,
  type InstallationChange,
  installationViewOf,
  type OriginUrl,
  originUrl,
  type ProxyOriginDecision,
  type ProxyOriginInput,
} from "../domain/installation.ts";
import type { InstallationRepository } from "./repository.ts";
import {
  type ChangeInstallationResult,
  changeInstallationSettings,
  type CompleteLoginError,
  completeLoginInstallation,
  type SessionRevoker,
  setupInstallation,
  type SetupInstallationDependencies,
  type SetupInstallationResult,
} from "./setup.ts";

export class InstallationService {
  readonly #dependencies: SetupInstallationDependencies;
  readonly #sessions: SessionRevoker;

  constructor(
    installationRepository: InstallationRepository,
    applicationRepository: Pick<ApplicationRepository, "hasHostname">,
    sessions: SessionRevoker,
  ) {
    this.#dependencies = { installationRepository, applicationRepository };
    this.#sessions = sessions;
  }

  current(): Installation | undefined {
    return this.#dependencies.installationRepository.current();
  }

  applicationsDomain(): ApplicationsDomain {
    const installation = this.current();
    if (!installation) throw new Error("Installation is not configured");

    return installation.applicationsDomain;
  }

  controlOriginUrl(): OriginUrl | undefined {
    const installation = this.current();
    return installation && originUrl(installation.controlOrigin);
  }

  setup(seed: InitialDomains | undefined): SetupInstallationResult {
    return setupInstallation(seed, this.#dependencies);
  }

  signInOrigin(input: ProxyOriginInput): ProxyOriginDecision {
    return decideSignInOrigin(this.current(), input);
  }

  completeLogin(
    origin: ControlOrigin,
  ):
    | { installation: InstallationView; firstLogin: boolean }
    | { error: CompleteLoginError } {
    const completed = completeLoginInstallation(origin, this.#dependencies);
    if ("error" in completed) return completed;

    return {
      firstLogin: completed.firstLogin,
      installation: installationViewOf(completed.installation),
    };
  }

  update(
    change: InstallationChange,
    session: SessionCheck,
  ): ChangeInstallationResult {
    return changeInstallationSettings(
      change,
      this.#dependencies,
      this.#sessions,
      session,
    );
  }
}
