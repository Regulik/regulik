import type { Artifact } from "../../artifacts/service/artifact.ts";
import type { ArtifactService } from "../../artifacts/service/artifact-service.ts";
import type { ReleaseService } from "../../releases/service/release-service.ts";
import type { ValidationFailure } from "../../../../../packages/contracts/control-error.ts";
import type { ApplicationView } from "../../../../../packages/contracts/application.ts";

export type ArtifactStore = Pick<ArtifactService, "save">;
export type ReleaseValidation = Pick<ReleaseService, "validate">;

export interface Upload {
  readonly artifact: Artifact;
  readonly compatibilityDate: string;
}

export type SubmissionFailure = { readonly error: ValidationFailure };

// Stores the bundle and validates it as a release of the application.
export async function submitRelease(
  artifacts: ArtifactStore,
  releases: ReleaseValidation,
  application: ApplicationView,
  { artifact, compatibilityDate }: Upload,
): Promise<SubmissionFailure | undefined> {
  await artifacts.save(artifact);

  const outcome = await releases.validate(
    {
      applicationId: application.id,
      artifactHash: artifact.hash,
      compatibilityDate,
      compatibilityFlags: [],
    },
    {
      hostname: application.domain.hostname,
      revision: application.revision,
    },
  );

  switch (outcome.kind) {
    case "passed":
      return undefined;
    case "rejected":
      return { error: { kind: outcome.reason, detail: outcome.detail } };
    case "unavailable":
      return {
        error: { kind: "validation_unavailable", detail: outcome.detail },
      };
  }
}
