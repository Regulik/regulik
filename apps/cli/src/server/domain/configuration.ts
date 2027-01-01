import * as v from "valibot";
import {
  overlapsApplications,
  serverConfiguration,
} from "../../../../../packages/contracts/server-configuration.ts";

export const configuration = serverConfiguration;
export const input = v.strictObject({
  ...v.partial(configuration).entries,
  passwordFile: v.optional(
    v.pipe(v.string(), v.nonEmpty(), v.maxLength(4095), v.regex(/^[^\0]+$/)),
  ),
});
export const password = v.pipe(
  v.string(),
  v.minLength(8),
  v.maxLength(128),
  v.regex(/^[^\r\n\0]+$/),
  v.brand("BootstrapPassword"),
);
export type Configuration = v.InferOutput<typeof configuration>;
export type Password = v.InferOutput<typeof password>;
export type Field = keyof Configuration | "adminPassword";
export type Answers = Partial<Record<Field, string | undefined>>;

const questions: Field[] = [
  "deployHostname",
  "applicationsDomain",
  "adminEmail",
  "adminPassword",
];

export function missing(answers: Answers, initialized: boolean): Field[] {
  return questions.filter((field) =>
    answers[field] === undefined && !(initialized && field === "adminPassword")
  );
}

export function validate(answers: Answers, initialized: boolean):
  | { error: string }
  | { config: Configuration; password?: Password } {
  const { adminPassword, ...values } = answers;
  const result = v.safeParse(configuration, values);
  if (!result.success) {
    return {
      error: "Invalid installation fields: " +
        result.issues.map((i) => i.path?.[0]?.key).join(", "),
    };
  }

  const config = result.output;
  if (overlapsApplications(config)) {
    return { error: "deployHostname overlaps applicationsDomain" };
  }

  if (initialized) return { config };

  const parsed = v.safeParse(password, adminPassword);
  if (!parsed.success) {
    return {
      error: "Invalid adminPassword (expected 8–128 characters on one line)",
    };
  }

  return { config, password: parsed.output };
}
