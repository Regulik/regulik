import { validator } from "hono-openapi";
import * as v from "valibot";
import { applicationName } from "../../../../../../../packages/contracts/application.ts";
import { errorResponse } from "../../../../shared/infra/route/error-response.ts";

export const applicationParam = validator(
  "param",
  v.object({ name: applicationName }),
  (result) => {
    return result.success ? undefined : errorResponse("invalid_name");
  },
);

export const createQuery = validator(
  "query",
  v.object({
    create: v.optional(v.pipe(
      v.picklist(["true", "false"]),
      v.transform((value) => value === "true"),
      v.boolean(),
      v.description("Provide at most once. Only true permits registration."),
    )),
  }),
  (result) => {
    return result.success ? undefined : errorResponse("invalid-request");
  },
  { options: { typeMode: "output" }, validationErrorResponse: false },
);
