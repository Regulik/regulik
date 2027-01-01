// The addresses and operator of an installed server.
import * as v from "valibot";
import { hostname } from "./route-manifest.ts";

export const serverConfiguration = v.strictObject({
  deployHostname: hostname,
  applicationsDomain: v.pipe(
    hostname,
    v.check((name) => v.is(hostname, "app." + name)),
  ),
  adminEmail: v.pipe(
    v.string(),
    v.email(),
    v.maxLength(254),
    v.regex(/^[a-zA-Z0-9._+%-]+@[a-zA-Z0-9.-]+$/),
  ),
});

export type ServerConfiguration = v.InferOutput<typeof serverConfiguration>;

// The deploy hostname must stay outside the zone that serves applications.
export function overlapsApplications(
  { deployHostname, applicationsDomain }: ServerConfiguration,
): boolean {
  return deployHostname === applicationsDomain ||
    deployHostname.endsWith("." + applicationsDomain);
}
