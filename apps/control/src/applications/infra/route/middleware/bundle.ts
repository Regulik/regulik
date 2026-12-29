import { defineMiddleware } from "hono/handler";
import { maxBundleBytes } from "../../../../../../../packages/contracts/bundle.ts";
import {
  type Artifact,
  createArtifact,
} from "../../../../artifacts/service/artifact.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

export type BundleEnv = {
  Variables: { artifact: Artifact };
};

// Buffers the upload, but never more than one chunk beyond the limit.
export const receiveBundle = defineMiddleware<BundleEnv>(async (c, next) => {
  if (c.req.method !== "POST") return await next();

  const body = c.req.raw.body;
  if (!body) return errorResponse("invalid_bundle");

  const reader = body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;

  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;

      size += chunk.value.byteLength;
      if (size > maxBundleBytes) {
        await reader.cancel().catch(() => undefined);
        return errorResponse("payload-too-large");
      }

      // A stream may reuse its buffer, so keep a copy of each chunk.
      chunks.push(new Uint8Array(chunk.value));
    }
  } catch {
    return errorResponse("invalid-request");
  } finally {
    reader.releaseLock();
  }

  if (size === 0) return errorResponse("invalid_bundle");

  const bundle = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bundle.set(chunk, offset);
    offset += chunk.byteLength;
  }

  c.set("artifact", createArtifact(bundle));

  return await next();
});
