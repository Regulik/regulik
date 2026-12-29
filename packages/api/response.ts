import { resolver, type ResponsesWithResolver } from "hono-openapi";
import * as v from "valibot";
import { type ErrorDefinition, httpStatus } from "../contracts/http-status.ts";

export function json(
  schema: v.GenericSchema,
  description = "The request has succeeded.",
): ResponsesWithResolver[string] {
  return {
    description,
    content: { "application/json": { schema: resolver(schema) } },
  };
}

export function failure<K extends string>(
  errors: Record<K, ErrorDefinition>,
  extensions: v.ObjectEntries = {},
): (first: K, ...others: K[]) => ResponsesWithResolver {
  return (first, ...others) => {
    const { statusCode } = errors[first];
    const variants = [first, ...others].map((key) => errors[key]);
    if (variants.some((e) => e.statusCode !== statusCode)) {
      throw new Error("Mixed HTTP statuses in error response");
    }

    const schema = v.strictObject({
      code: v.picklist(variants.map((e) => e.code)),
      message: v.string(),
      statusCode: v.literal(statusCode),
      ...extensions,
    });
    return {
      [httpStatus[statusCode]]: json(
        schema,
        variants.map((e) => e.message).join(" "),
      ),
    };
  };
}
