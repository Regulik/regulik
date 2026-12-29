import type { Artifact } from "../../artifacts/service/artifact.ts";
import type { SessionCheck } from "../../shared/service/session.ts";
import type { ArtifactStore } from "./deploy.ts";

// Accepts an upload for the application that the deploy token belongs to.
export async function deployWithToken(
  artifacts: ArtifactStore,
  credential: SessionCheck,
  artifact: Artifact,
): Promise<{ error: "unauthorized" } | undefined> {
  // The token may have been rotated while the bundle was uploading.
  if (!credential.isActive()) return { error: "unauthorized" };

  await artifacts.save(artifact);

  return undefined;
}
