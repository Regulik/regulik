import { readFile, writeFile } from "node:fs/promises";
import type { Directories } from "./directories.ts";
import { join } from "node:path";
import type { Bindings } from "../../../../apps/gateway/src/shared/infra/workerd/bindings.ts";
import {
  routeFileSuffix,
  type RouteManifest,
} from "../../../../packages/contracts/route-manifest.ts";
import { bundle } from "../../../support/fixtures/route-manifest.ts";

export interface Storage {
  routes: Bindings["routes"];
  artifacts: Bindings["artifacts"];
  routePath: string;
  artifactPath: string;
}

function directory(root: string): Bindings["routes"] {
  return {
    async fetch(request) {
      const path = new URL(request.url).pathname;

      try {
        const bytes = await readFile(join(root, path));
        return new Response(bytes);
      } catch (error) {
        if (
          error instanceof Error && "code" in error && error.code === "ENOENT"
        ) {
          return new Response(null, { status: 404 });
        }

        throw error;
      }
    },
  };
}

export async function storage(
  route: RouteManifest,
  { routes, artifacts }: Directories,
): Promise<Storage> {
  const routePath = join(routes, route.hostname + routeFileSuffix);
  const artifactPath = join(artifacts, "sha256", route.artifactHash + ".js");

  await writeFile(routePath, JSON.stringify(route));
  await writeFile(artifactPath, bundle);

  return {
    routes: directory(routes),
    artifacts: directory(artifacts),
    routePath,
    artifactPath,
  };
}
