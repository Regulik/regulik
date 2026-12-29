import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import {
  candidateManifest,
  type Release,
  type ReleaseIdentity,
  stateAfter,
  type ValidationOutcome,
} from "../domain/release.ts";
import type { CandidateValidator, ReleaseRepository } from "./ports.ts";

export type ReleaseValidationResult =
  | { readonly kind: "passed"; readonly release: Release }
  | Exclude<ValidationOutcome, { kind: "passed" }>;

export class ReleaseService {
  readonly #repository: ReleaseRepository;
  readonly #validator: CandidateValidator;

  constructor(repository: ReleaseRepository, validator: CandidateValidator) {
    this.#repository = repository;
    this.#validator = validator;
  }

  // Repeating the call revalidates anything that has not passed yet, so an
  // interrupted or failed validation needs no separate recovery.
  async validate(
    identity: ReleaseIdentity,
    target: { hostname: RouteManifest["hostname"]; revision: number },
  ): Promise<ReleaseValidationResult> {
    const release = this.#repository.findOrCreate(identity);
    if (release.validation.status === "validated") {
      return { kind: "passed", release };
    }

    this.#repository.saveValidation(release.id, { status: "validating" });

    const outcome = await this.#validator.validate(
      candidateManifest(release, target.hostname, target.revision),
    );
    const stored = this.#repository.saveValidation(
      release.id,
      stateAfter(outcome, new Date()),
    );

    // A concurrent request may have passed in the meantime.
    if (stored.validation.status === "validated") {
      return { kind: "passed", release: stored };
    }

    // A passed outcome is always stored as validated.
    return outcome.kind === "passed" ? { kind: "unavailable" } : outcome;
  }
}
