import { readFileSync } from "node:fs";
import { createServer, request as httpRequest } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { documentationApp } from "../../packages/api/docs.ts";

const docs = await documentationApp();
const dir = fileURLToPath(new URL(".", import.meta.url));
const ui = join(dir, "../../node_modules/swagger-ui-dist");
const specs = join(dir, "../../packages/api/generated");

function loopbackOrigin(name: string, fallback: string, protocol: string): URL {
  const url = new URL(process.env[name] ?? fallback);
  if (
    url.protocol !== protocol ||
    !["127.0.0.1", "localhost"].includes(url.hostname) ||
    url.username || url.password || url.pathname !== "/" || url.search ||
    url.hash
  ) {
    throw new Error(name + " must be a " + protocol + "// loopback origin");
  }
  return url;
}

const gateway = loopbackOrigin(
  "GATEWAY_API_URL",
  "http://127.0.0.1:8081",
  "http:",
);
const services = {
  control: {
    target: loopbackOrigin(
      "CONTROL_API_URL",
      "http://127.0.0.1:3000",
      "http:",
    ),
    origin: loopbackOrigin(
      "CONTROL_PUBLIC_URL",
      "https://127.0.0.1:8443",
      "https:",
    ),
  },
  gateway: { target: gateway, origin: gateway },
};
const files = new Map<string, readonly [string, string]>([
  ["/", ["text/html", join(dir, "index.html")]],
  ["/swagger-ui.css", ["text/css", join(ui, "swagger-ui.css")]],
  ["/swagger-ui-bundle.js", [
    "text/javascript",
    join(ui, "swagger-ui-bundle.js"),
  ]],
  ["/control.openapi.yaml", [
    "application/yaml",
    join(specs, "control.openapi.yaml"),
  ]],
  ["/gateway.openapi.yaml", [
    "application/yaml",
    join(specs, "gateway.openapi.yaml"),
  ]],
]);

createServer(async (req, res) => {
  const url = req.url ?? "/";
  const file = files.get(url);
  if (!["localhost:8090", "127.0.0.1:8090"].includes(req.headers.host ?? "")) {
    res.writeHead(404).end();
    return;
  }

  if (
    req.method === "GET" &&
    (url === "/control/openapi" || url === "/gateway/openapi")
  ) {
    const spec = await docs.request(url);
    res.writeHead(spec.status, {
      "Content-Type": spec.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-store",
    });
    res.end(await spec.text());
    return;
  }

  if (file && req.method === "GET") {
    try {
      const bytes = readFileSync(file[1]);
      res.writeHead(200, {
        "Content-Type": file[0] + "; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
      });
      res.end(bytes);
    } catch {
      res.writeHead(500).end("Run deno task api:generate first.");
    }
    return;
  }

  if (!url.startsWith("/") || !["GET", "POST"].includes(req.method ?? "")) {
    res.writeHead(404).end();
    return;
  }

  const service = url.startsWith("/_internal/") ? "gateway" : "control";
  const config = services[service];
  const target = new URL(url, config.target);
  const upstream = httpRequest(target, {
    method: req.method,
    headers: {
      ...req.headers,
      host: config.origin.host,
      origin: config.origin.origin,
      "x-forwarded-for": "127.0.0.1",
      "x-forwarded-proto": config.origin.protocol.slice(0, -1),
    },
  }, (response) => {
    res.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(res);
  });
  upstream.on("error", () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(502, {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    }).end(service + " API unavailable");
  });
  req.pipe(upstream);
}).listen(
  8090,
  "127.0.0.1",
  () => console.log("Regulik API docs at http://127.0.0.1:8090"),
);
