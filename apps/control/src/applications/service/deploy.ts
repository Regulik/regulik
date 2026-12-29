import type { SessionCheck } from "../../shared/service/session.ts";
import type { Artifact } from "../../artifacts/service/artifact.ts";
import type { ArtifactService } from "../../artifacts/service/artifact-service.ts";
import type { ApplicationName } from "../../../../../packages/contracts/application.ts";
import { describe } from "../domain/application.ts";
import {
  type ApplicationsDomainSource,
  getOrRegisterApplication,
} from "./registration.ts";
import type { ApplicationRepository } from "./repository.ts";

export type ArtifactStore = Pick<ArtifactService, "save">;

// Accepts an upload from an operator session.
async function deploy(
  repository: ApplicationRepository,
  domains: ApplicationsDomainSource,
  artifacts: ArtifactStore,
  name: ApplicationName,
  allowCreate: boolean,
  session: SessionCheck,
  artifact: Artifact,
) {
  const registered = repository.transaction(name, (tx) => {
    if (!session.isActive()) return { error: "unauthorized" as const };

    const result = getOrRegisterApplication(tx, name, domains, allowCreate);
    if ("error" in result) return result;

    return { application: describe(result.application) };
  });
  if ("error" in registered) return registered;

  await artifacts.save(artifact);

  return registered;
}

export { deploy };
