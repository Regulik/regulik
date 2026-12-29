import { validator } from "hono-openapi";
import * as v from "valibot";
import {
  operationKey,
  tokenGeneration,
} from "../../../../../../../packages/contracts/application.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

// Hono provides lowercase names. Keep the public spelling for generated clients.
const headers = v.record(v.string(), v.string());

export const idempotencyKey = v.pipe(
  operationKey,
  v.description(
    "Generate one UUID v7 per operation. Reuse it only for an identical retry.",
  ),
);

export const createHeaders = validator(
  "header",
  v.pipe(
    headers,
    v.transform((values) => ({ "Idempotency-Key": values["idempotency-key"] })),
    v.object({ "Idempotency-Key": idempotencyKey }),
  ),
  (result) => {
    return result.success ? undefined : errorResponse("invalid_token_key");
  },
  { options: { typeMode: "output" } },
);

export const rotateHeaders = v.pipe(
  headers,
  v.transform((values) => ({
    "Idempotency-Key": values["idempotency-key"],
    "X-Token-Generation": values["x-token-generation"],
  })),
  v.object({
    "Idempotency-Key": idempotencyKey,
    "X-Token-Generation": v.pipe(
      v.string(),
      v.regex(/^(0|[1-9][0-9]*)$/),
      v.toNumber(),
      tokenGeneration,
      v.description(
        "Use tokenGeneration from application status. Preserve it across retries.",
      ),
    ),
  }),
);
