import type { SessionCheck } from "../../shared/service/session.ts";
import {
  type ArtifactStore,
  type ReleaseValidation,
  submitRelease,
  type Upload,
} from "./submit-release.ts";
import type { ApplicationName } from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import {
  type ApplicationsDomainSource,
  getOrRegisterApplication,
} from "./registration.ts";
import type { ApplicationRepository } from "./repository.ts";

// Accepts an upload from an operator session.
async function deploy(
  repository: ApplicationRepository,
  domains: ApplicationsDomainSource,
  artifacts: ArtifactStore,
  releases: ReleaseValidation,
  name: ApplicationName,
  allowCreate: boolean,
  session: SessionCheck,
  upload: Upload,
) {
  const registered = repository.transaction(name, (tx) => {
    if (!session.isActive()) return { error: "unauthorized" as const };

    const result = getOrRegisterApplication(tx, name, domains, allowCreate);
    if ("error" in result) return result;

    return { application: describe(result.application) };
  });
  if ("error" in registered) return registered;

  const failure = await submitRelease(
    artifacts,
    releases,
    registered.application,
    upload,
  );

  return failure ?? registered;
}

export { deploy };
