import type { ApplicationView } from "../../../../../packages/contracts/application.ts";
import type { SessionCheck } from "../../shared/service/session.ts";
import {
  type Pipeline,
  type Submission,
  submitRelease,
  type Upload,
} from "./submit-release.ts";

// Accepts an upload for the application that the deploy token belongs to.
export async function deployWithToken(
  pipeline: Pipeline,
  application: ApplicationView,
  credential: SessionCheck,
  upload: Upload,
): Promise<Submission> {
  // The token may have been rotated while the bundle was uploading.
  if (!credential.isActive()) return { error: "unauthorized" };

  return await submitRelease(pipeline, application, upload, credential);
}
