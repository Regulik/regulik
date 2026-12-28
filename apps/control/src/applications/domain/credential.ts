import * as v from "valibot";

export const tokenHash = v.pipe(
  v.string(),
  v.regex(/^[0-9a-f]{128}$/),
  v.brand("TokenHash"),
);

export type TokenHash = v.InferOutput<typeof tokenHash>;
