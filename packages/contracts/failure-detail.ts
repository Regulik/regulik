import * as v from "valibot";

const maxLength = 500;

export const failureDetail = v.pipe(
  v.string(),
  v.minLength(1),
  v.maxLength(maxLength),
  v.description(
    "Why the deployment failed. May contain text produced by the bundle.",
  ),
);

// The text comes from application code and ends up in terminals and CI logs.
export function toFailureDetail(text: string): string | undefined {
  const printable = text
    .replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ")
    .trim()
    .slice(0, maxLength)
    // The cut may split a surrogate pair.
    .replace(/[\uD800-\uDBFF]$/, "");

  return printable || undefined;
}
