import type { ArtifactHash } from "../../../../../packages/contracts/route-manifest.ts";

// A stored bundle. Its identity and location follow from its content.
export interface StoredArtifact {
  readonly hash: ArtifactHash;
  readonly size: number;
  readonly storageKey: string;
  readonly createdAt: Date;
}

// The Gateway reads the same layout through its artifacts binding.
export function storageKey(hash: ArtifactHash): string {
  return "sha256/" + hash + ".js";
}
