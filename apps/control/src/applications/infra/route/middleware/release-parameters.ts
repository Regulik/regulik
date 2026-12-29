import { validator } from "hono-openapi";
import * as v from "valibot";
import { compatibilityDate } from "../../../../../../../packages/contracts/route-manifest.ts";
import { idempotencyKey } from "./operation-key.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

// Hono provides lowercase names. Keep the public spelling for generated clients.
const headers = v.pipe(
  v.record(v.string(), v.string()),
  v.transform((values) => ({
    "Idempotency-Key": values["idempotency-key"],
    "X-Compatibility-Date": values["x-compatibility-date"],
    ...(values["x-compatibility-flags"] === undefined
      ? {}
      : { "X-Compatibility-Flags": values["x-compatibility-flags"] }),
  })),
  v.object({
    "Idempotency-Key": idempotencyKey,
    "X-Compatibility-Date": compatibilityDate,
    "X-Compatibility-Flags": v.exactOptional(v.pipe(
      v.string(),
      v.maxLength(0),
      v.description("No flags are supported yet. Omit or leave empty."),
    )),
  }),
);

export const releaseHeaders = validator(
  "header",
  headers,
  (result) => {
    if (result.success) return undefined;

    const header = result.error[0]?.path?.[0];
    const key = typeof header === "object" ? header.key : header;
    if (key === "Idempotency-Key") return errorResponse("invalid_token_key");
    if (key === "X-Compatibility-Date") {
      return errorResponse("invalid_compatibility_date");
    }

    return errorResponse("unsupported_compatibility_flags");
  },
  { options: { typeMode: "output" } },
);
