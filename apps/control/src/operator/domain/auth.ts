import * as v from "valibot";

export const authSecret = v.pipe(
  v.string(),
  v.minLength(32),
  v.brand("AuthSecret"),
);

export type AuthSecret = v.InferOutput<typeof authSecret>;

export const sessionToken = v.pipe(
  v.string(),
  v.nonEmpty(),
  v.brand("SessionToken"),
);

export type SessionToken = v.InferOutput<typeof sessionToken>;

// Password limits match the Better Auth defaults.
export const operatorCredentials = v.object({
  email: v.pipe(v.string(), v.email(), v.maxLength(254)),
  password: v.pipe(v.string(), v.minLength(8), v.maxLength(128)),
});

// Sign-in leaves the format to Better Auth and only bounds the input.
export const signInInput = v.object({
  email: v.pipe(v.string(), v.nonEmpty(), v.maxLength(254)),
  password: v.pipe(v.string(), v.nonEmpty(), v.maxLength(128)),
  rememberMe: v.optional(v.boolean()),
});
