import type { ArtifactHash } from "../../../../../packages/contracts/route-manifest.ts";
import type { StoredArtifact } from "../domain/artifact.ts";
import type { Artifact } from "./artifact.ts";

export interface ArtifactFiles {
  // Publishes the whole file or nothing and never replaces existing content.
  write(artifact: Artifact): Promise<void>;
}

export interface ArtifactRepository {
  // Returns the first record of this hash when it is already known.
  record(hash: ArtifactHash, size: number): StoredArtifact;
}
