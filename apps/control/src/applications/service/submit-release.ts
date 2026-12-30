import type { Artifact } from "../../artifacts/service/artifact.ts";
import type { ArtifactService } from "../../artifacts/service/artifact-service.ts";
import type { PublicationService } from "../../deployments/service/publication-service.ts";
import type { SessionCheck } from "../../shared/service/session.ts";
import type { ReleaseService } from "../../releases/service/release-service.ts";
import type { ValidationFailure } from "../../../../../packages/contracts/control-error.ts";
import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import type {
  ApplicationView,
  OperationKey,
} from "../../../../../packages/contracts/application.ts";

export type ArtifactStore = Pick<ArtifactService, "save">;
export type ReleaseValidation = Pick<ReleaseService, "validate">;
export type Publication = Pick<
  PublicationService,
  "begin" | "publish" | "reconcile" | "status"
>;

export interface Pipeline {
  readonly artifacts: ArtifactStore;
  readonly releases: ReleaseValidation;
  readonly publication: Publication;
}

export interface Upload {
  readonly artifact: Artifact;
  readonly compatibilityDate: string;
  readonly key: OperationKey;
}

export interface Outcome {
  readonly releaseId: RouteManifest["releaseId"];
  readonly revision: RouteManifest["revision"];
  readonly status: "applied" | "pending";
  // Whether this request applied it.
  readonly changed: boolean;
  readonly detail?: string | undefined;
}

export type PublicationFailed =
  | { readonly error: ValidationFailure }
  | {
    readonly error:
      | "publication_conflict"
      | "publication_pending"
      | "token_key_conflict";
  };

export type Submission =
  | Outcome
  | PublicationFailed
  | { readonly error: "unauthorized" };

export function toOutcome(
  result: Awaited<ReturnType<Publication["publish"]>>,
): Outcome | PublicationFailed {
  switch (result.kind) {
    case "superseded":
      return { error: "publication_conflict" };
    case "blocked":
      return { error: "publication_pending" };
    case "rejected":
      return {
        error: { kind: "health_check_failed", detail: result.detail },
      };
    case "applied":
    case "pending": {
      const { releaseId, revision } = result.manifest;

      return {
        releaseId,
        revision,
        status: result.kind,
        changed: result.kind === "applied" && result.changed,
        detail: result.kind === "pending" ? result.detail : undefined,
      };
    }
  }
}

// Stores the bundle, validates it as a release and publishes its route.
export async function submitRelease(
  { artifacts, releases, publication }: Pipeline,
  application: ApplicationView,
  { artifact, compatibilityDate, key }: Upload,
  credential: SessionCheck,
): Promise<Submission> {
  // Before any slow work, to notice deployments that overlap this one.
  const started = publication.begin({
    key,
    applicationId: application.id,
    request: {
      kind: "deploy",
      artifactHash: artifact.hash,
      compatibilityDate,
    },
  });
  if (started.kind === "key_reused") return { error: "token_key_conflict" };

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

  if (outcome.kind === "rejected") {
    return { error: { kind: outcome.reason, detail: outcome.detail } };
  }
  if (outcome.kind === "unavailable") {
    return {
      error: { kind: "validation_unavailable", detail: outcome.detail },
    };
  }

  // Access may have been revoked while the bundle was validating.
  if (!credential.isActive()) return { error: "unauthorized" };

  const { release } = outcome;
  return toOutcome(
    await publication.publish(key, {
      applicationId: application.id,
      hostname: application.domain.hostname,
      applicationRevision: application.revision,
      releaseId: release.id,
      artifactHash: release.artifactHash,
      compatibilityDate: release.compatibilityDate,
      compatibilityFlags: release.compatibilityFlags,
    }),
  );
}
