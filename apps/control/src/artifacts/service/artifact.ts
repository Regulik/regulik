import { createHash } from "node:crypto";
import * as v from "valibot";
import {
  type ArtifactHash,
  artifactHash,
} from "../../../../../packages/contracts/route-manifest.ts";

export interface Artifact {
  readonly hash: ArtifactHash;
  readonly bytes: Uint8Array<ArrayBuffer>;
}

// The hash is always computed here, never taken from the client.
export function createArtifact(bytes: Uint8Array<ArrayBuffer>): Artifact {
  const hash = createHash("sha256").update(bytes).digest("hex");
  return { hash: v.parse(artifactHash, hash), bytes };
}
