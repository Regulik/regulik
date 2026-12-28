import type { SessionCheck } from "../../shared/service/session.ts";
import {
  controlHostname,
  type ControlOrigin,
  decideLoginInstallation,
  domainsOverlap,
  type InitialDomains,
  type Installation,
  type InstallationChange,
} from "../domain/installation.ts";
import type { ApplicationRepository } from "../../applications/service/repository.ts";
import type { InstallationRepository } from "./repository.ts";

export type SetupInstallationError =
  | "overlap"
  | "application_hostname_conflict";

export type SetupInstallationResult =
  | { installation: Installation | undefined }
  | { error: SetupInstallationError };

export interface SetupInstallationDependencies {
  installationRepository: InstallationRepository;
  applicationRepository: Pick<ApplicationRepository, "hasHostname">;
}

export interface SessionRevoker {
  revokeAllSessions(): void;
}

export function setupInstallation(
  seed: InitialDomains | undefined,
  dependencies: SetupInstallationDependencies,
): SetupInstallationResult {
  const { installationRepository, applicationRepository } = dependencies;

  return installationRepository.transaction((tx) => {
    const current = tx.current;
    if (current) return { installation: current };
    if (!seed) return { installation: undefined };

    if (domainsOverlap(seed.controlOrigin, seed.applicationsDomain)) {
      return { error: "overlap" };
    }
    if (
      applicationRepository.hasHostname(controlHostname(seed.controlOrigin))
    ) {
      return { error: "application_hostname_conflict" };
    }

    return { installation: tx.insert(seed) };
  });
}

export type CompleteLoginError =
  | "origin_required"
  | "domain_required"
  | "origin_conflict"
  | "application_hostname_conflict";

export type CompleteLoginResult =
  | { installation: Installation; firstLogin: boolean }
  | { error: CompleteLoginError };

export function completeLoginInstallation(
  candidateOrigin: ControlOrigin | undefined,
  dependencies: SetupInstallationDependencies,
): CompleteLoginResult {
  const { installationRepository, applicationRepository } = dependencies;
  return installationRepository.transaction((tx) => {
    const decision = decideLoginInstallation(tx.current, candidateOrigin);
    if ("error" in decision) return { error: decision.error };

    if (decision.kind === "reuse") {
      return { installation: decision.installation, firstLogin: false };
    }

    const initial: InitialDomains = decision.installation;
    if (
      applicationRepository.hasHostname(controlHostname(initial.controlOrigin))
    ) {
      return { error: "application_hostname_conflict" };
    }

    return {
      installation: tx.insert(initial),
      firstLogin: true,
    };
  });
}

export type ChangeInstallationResult =
  | { installation: Installation; originChanged: boolean }
  | {
    error:
      | "overlap"
      | "origin_conflict"
      | "revision_conflict"
      | "unauthorized"
      | "incomplete";
  };

export function changeInstallationSettings(
  change: InstallationChange,
  dependencies: SetupInstallationDependencies,
  sessions: SessionRevoker,
  session: SessionCheck,
): ChangeInstallationResult {
  return dependencies.installationRepository.transaction((tx) => {
    if (!session.isActive()) return { error: "unauthorized" };

    const current = tx.current;
    if (!current) return { error: "incomplete" };
    if (current.revision !== change.revision) {
      return { error: "revision_conflict" };
    }

    const nextOrigin = change.controlOrigin ?? current.controlOrigin;
    const nextDomain = change.applicationsDomain ?? current.applicationsDomain;
    const originChanged = nextOrigin !== current.controlOrigin;
    if (!originChanged && nextDomain === current.applicationsDomain) {
      return { installation: current, originChanged: false };
    }
    if (domainsOverlap(nextOrigin, nextDomain)) {
      return { error: "overlap" };
    }
    if (
      originChanged &&
      dependencies.applicationRepository.hasHostname(
        controlHostname(nextOrigin),
      )
    ) {
      return { error: "origin_conflict" };
    }

    const updated = tx.update(
      { controlOrigin: nextOrigin, applicationsDomain: nextDomain },
      change.revision,
    );
    if (!updated) return { error: "revision_conflict" };
    if (originChanged) sessions.revokeAllSessions();

    return { installation: updated, originChanged };
  });
}
