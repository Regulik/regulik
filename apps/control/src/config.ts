import * as v from "valibot";

const nonEmpty = v.pipe(v.string(), v.nonEmpty());

const environment = v.object({
  DATABASE_PATH: v.optional(nonEmpty, "/var/lib/regulik/control.db"),
  ARTIFACTS_PATH: v.optional(nonEmpty, "/var/lib/regulik/artifacts"),
  GATEWAY_URL: v.optional(v.pipe(v.string(), v.url()), "http://127.0.0.1:8081"),
  ROUTES_PATH: v.optional(nonEmpty, "/var/lib/regulik/routes"),
  CREDENTIALS_DIRECTORY: v.optional(nonEmpty, "/run/credentials/regulik"),
  PORT: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^[0-9]+$/),
      v.toNumber(),
      v.minValue(1),
      v.maxValue(65535),
    ),
    "3000",
  ),
});

export function parseEnvironment(
  env: Record<string, string | undefined>,
): v.InferOutput<typeof environment> {
  const parsed = v.safeParse(environment, env);
  if (!parsed.success) {
    const names = parsed.issues.map((issue) => String(issue.path?.[0]?.key));
    throw new Error("Invalid environment variables: " + names.join(", "));
  }

  return parsed.output;
}
