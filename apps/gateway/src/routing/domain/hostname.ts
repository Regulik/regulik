import * as v from "valibot";
import {
  type Hostname,
  hostname,
} from "../../../../../packages/contracts/route-manifest.ts";

export function normalizeHost(value: string): Hostname | null {
  const [name, port, ...rest] = value.toLowerCase().split(":");

  if (
    rest.length ||
    (port !== undefined && (!/^\d{1,5}$/.test(port) || Number(port) > 65535))
  ) return null;

  const result = v.safeParse(hostname, name?.replace(/\.$/, ""));

  return result.success ? result.output : null;
}
