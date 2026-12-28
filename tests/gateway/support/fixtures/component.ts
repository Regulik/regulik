import { withDirectories } from "./directories.ts";
import type { RouteManifest } from "../../../../packages/contracts/route-manifest.ts";
import type { Bindings } from "../../../../apps/gateway/src/shared/infra/workerd/bindings.ts";
import { workerLoader } from "../fakes/worker-loader.ts";
import { type Storage, storage } from "./storage.ts";
import { createApplication } from "../../../support/fixtures/application.js";
import { deadline } from "../fakes/deadline.ts";
import { bundle, manifest } from "../../../support/fixtures/route-manifest.ts";

export function appRequest(
  route: RouteManifest,
  init: RequestInit = {},
): Request {
  const headers = new Headers(init.headers);
  headers.set("host", route.hostname);

  return new Request("https://" + route.hostname + "/items?q=1", {
    ...init,
    headers,
  });
}

export const component = withDirectories.extend<{
  route: RouteManifest;
  files: Storage;
  env: Bindings;
  clock: ReturnType<typeof deadline>;
  request: Request;
}>({
  route: ({ task: _task }, use) => use(manifest()),
  files: async ({ route, directories }, use) =>
    use(await storage(route, directories)),
  env: ({ files }, use) =>
    use({
      routes: files.routes,
      artifacts: files.artifacts,
      loader: workerLoader(({ mainModule, modules }) => {
        if (modules[mainModule] !== bundle) {
          throw new Error("Unknown fixture bundle");
        }

        return createApplication().fetch;
      }),
    }),
  clock: async ({ task: _task }, use) => {
    await using clock = deadline();
    await use(clock);
  },
  request: ({ route }, use) => use(appRequest(route)),
});
