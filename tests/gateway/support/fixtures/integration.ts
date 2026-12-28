import { withDirectories } from "./directories.ts";
import type { RouteManifest } from "../../../../packages/contracts/route-manifest.ts";
import { type Gateway, startGateway } from "../gateway.ts";

export const it = withDirectories.extend<
  { gateway: Gateway; route: RouteManifest }
>({
  gateway: async ({ directories }, use) => {
    await using gateway = await startGateway(directories);
    await use(gateway);
  },
  route: async ({ gateway }, use) => {
    const route = await gateway.candidate("one", "v1");
    await use(route);
  },
});
