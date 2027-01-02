// Plain JavaScript on purpose: type stripping would add memory to every app.
// One Node process per application.
import { serve } from "@hono/node-server";

const [artifact, port] = process.argv.slice(2);
const app = (await import(artifact)).default;

serve({
  fetch: (request) => app.fetch(request),
  port: Number(port),
  hostname: "127.0.0.1",
});
