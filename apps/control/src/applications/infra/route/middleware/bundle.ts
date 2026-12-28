import { defineMiddleware } from "hono/handler";
import { maxBundleBytes } from "../../../../../../../packages/contracts/bundle.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

export const validateBundleSize = defineMiddleware(async (c, next) => {
  if (c.req.method !== "POST") return await next();

  const body = c.req.raw.body;
  if (!body) return errorResponse("invalid_bundle");

  const reader = body.getReader();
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
    }
  } catch {
    return errorResponse("invalid-request");
  } finally {
    reader.releaseLock();
  }

  if (size === 0) return errorResponse("invalid_bundle");

  return await next();
});
