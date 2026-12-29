import type { ApplicationView } from "../../../../../packages/contracts/application.ts";
import type { SessionCheck } from "../../shared/service/session.ts";
import {
  type ArtifactStore,
  type ReleaseValidation,
  type SubmissionFailure,
  submitRelease,
  type Upload,
} from "./submit-release.ts";

// Accepts an upload for the application that the deploy token belongs to.
export async function deployWithToken(
  artifacts: ArtifactStore,
  releases: ReleaseValidation,
  application: ApplicationView,
  credential: SessionCheck,
  upload: Upload,
): Promise<SubmissionFailure | { error: "unauthorized" } | undefined> {
  // The token may have been rotated while the bundle was uploading.
  if (!credential.isActive()) return { error: "unauthorized" };

  return await submitRelease(artifacts, releases, application, upload);
}
