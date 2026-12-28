import * as v from "valibot";
import type {
  Application,
  ApplicationName,
  PrimaryDomain,
} from "../../../../../packages/contracts/application.ts";
import {
  type Hostname,
  hostname,
} from "../../../../../packages/contracts/route-manifest.ts";

export type Registration =
  | { kind: "register"; domain: PrimaryDomain }
  | { kind: "reuse"; application: Application }
  | { error: "invalid_hostname" | "not_found" };

export function decideRegistration(
  name: ApplicationName,
  domain: Hostname,
  allowCreate: boolean,
  existing: Application | undefined,
): Registration {
  if (existing) return { kind: "reuse", application: existing };

  const host = v.safeParse(hostname, name + "." + domain);
  if (!host.success) return { error: "invalid_hostname" };
  if (!allowCreate) return { error: "not_found" };

  // The address is reserved at once, but DNS and TLS are not confirmed yet.
  return {
    kind: "register",
    domain: { hostname: host.output, state: "pending" },
  };
}
