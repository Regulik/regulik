import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";

export function samePublication(
  current: RouteManifest,
  expected: RouteManifest,
): boolean {
  // Both objects have been reconstructed in schema order by Valibot.
  return JSON.stringify(current) === JSON.stringify(expected);
}
