// All applications in one Node process. Like the Gateway it reads the route on
// each request and loads code on first use. It gives up isolation between apps,
// and Node cannot unload the module of a replaced release.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serve } from "@hono/node-server";

const [routes, artifacts, port] = process.argv.slice(2);

serve({
  async fetch(request) {
    const host = new URL(request.url).hostname;
    const file = join(routes, host + ".json");
    const route = JSON.parse(await readFile(file, "utf8"));
    const artifact = join(artifacts, "sha256", route.artifactHash + ".js");
    const app = (await import(artifact)).default;

    return app.fetch(request);
  },
  port: Number(port),
  hostname: "127.0.0.1",
});
