import * as v from "valibot";
import {
  type Hostname,
  hostname,
} from "../../../packages/contracts/route-manifest.ts";

export function domain(
  value: string,
): { applicationsDomain(): Hostname } {
  const parsed = v.parse(hostname, value);
  return { applicationsDomain: () => parsed };
}
