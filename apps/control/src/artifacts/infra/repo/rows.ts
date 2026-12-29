import * as v from "valibot";
import { maxBundleBytes } from "../../../../../../packages/contracts/bundle.ts";
import { artifactHash } from "../../../../../../packages/contracts/route-manifest.ts";
import { storageKey, type StoredArtifact } from "../../domain/artifact.ts";

// Column types are not checked by SQLite or Drizzle, so parse stored rows.
const artifactRow = v.object({
  hash: artifactHash,
  size: v.pipe(
    v.number(),
    v.safeInteger(),
    v.minValue(1),
    v.maxValue(maxBundleBytes),
  ),
  createdAt: v.date(),
});

export function toStoredArtifact(row: unknown): StoredArtifact {
  const artifact = v.parse(artifactRow, row);
  return { ...artifact, storageKey: storageKey(artifact.hash) };
}
