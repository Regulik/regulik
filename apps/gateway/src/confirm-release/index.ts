import type { RouteManifest } from "../../../../packages/contracts/route-manifest.ts";
import { type Bindings, readRoute } from "../runtime/index.ts";

export async function matchesPublished(
  env: Bindings,
  expected: RouteManifest,
): Promise<
  | "match"
  | "conflict"
  | "invalid-manifest"
  | "hostname-mismatch"
  | "storage-unavailable"
> {
  const current = await readRoute(env, expected.hostname);

  if (current.kind === "not-found") return "conflict";
  if (current.kind !== "found") return current.kind;

  // Both objects have been reconstructed in schema order by Valibot.
  return JSON.stringify(current.route) === JSON.stringify(expected)
    ? "match"
    : "conflict";
}
