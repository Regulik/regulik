import type { PublicationCheckFailure } from "../../../../../packages/contracts/gateway.ts";
import type { RouteManifest } from "../../../../../packages/contracts/route-manifest.ts";
import { samePublication } from "../domain/publication.ts";
import type { PublishedRoutes } from "./ports.ts";

export async function matchesPublished(
  routes: PublishedRoutes,
  expected: RouteManifest,
): Promise<"match" | PublicationCheckFailure> {
  const current = await routes.read(expected.hostname);

  if (current.kind === "not-found") return "conflict";
  if (current.kind !== "found") return current.kind;

  return samePublication(current.route, expected) ? "match" : "conflict";
}
