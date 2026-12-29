import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import type {
  Release,
  ReleaseId,
  ReleaseIdentity,
  ValidationOutcome,
  ValidationState,
} from "../domain/release.ts";

export interface ReleaseRepository {
  // Returns the release that already has this identity, if any.
  findOrCreate(identity: ReleaseIdentity): Release;
  // A validated release is final. Returns what is stored afterwards.
  saveValidation(id: ReleaseId, state: ValidationState): Release;
}

export interface CandidateValidator {
  validate(candidate: RouteManifest): Promise<ValidationOutcome>;
}
