type CheckedRegistration = "confirm" | "require-existing";
export type Registration = "create" | CheckedRegistration;

export function decideRegistration(
  registration: CheckedRegistration,
  exists: boolean,
): "use-existing" | "confirm" | "missing" {
  if (exists) return "use-existing";

  return registration === "confirm" ? "confirm" : "missing";
}

export function resolveRegistrationMode(
  options: { create?: boolean | undefined; json?: boolean | undefined },
  interactive: boolean,
): Registration {
  if (options.create) return "create";

  return interactive && !options.json ? "confirm" : "require-existing";
}
