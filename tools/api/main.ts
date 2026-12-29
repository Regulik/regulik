import { serve, type ServerType } from "@hono/node-server";
import { spawn } from "node:child_process";
import { randomBytes, randomUUIDv7 } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { server } from "../../apps/control/src/server.ts";
import { openDatabase } from "../../apps/control/src/shared/infra/persistence/database.ts";
import gateway from "../../apps/gateway/src/internal.ts";
import type { Bindings } from "../../apps/gateway/src/shared/infra/workerd/bindings.ts";
import { createApplication } from "../../tests/support/fixtures/application.js";
import {
  bundle,
  manifest,
} from "../../tests/support/fixtures/route-manifest.ts";
import { storage } from "../../tests/gateway/support/fixtures/storage.ts";
import { workerLoader } from "../../tests/gateway/support/fakes/worker-loader.ts";

type Service = "control" | "gateway";
type RunningServer = { listener: ServerType; url: string };
type ControlServer = RunningServer & { db: ReturnType<typeof openDatabase> };
type Fetch = (request: Request) => Response | Promise<Response>;

const account = { email: "admin@example.com", password: "test-password-m2" };
const origin = "https://deploy.example.com";
const services = new Set<Service>();

for (const service of process.argv.slice(2).filter((arg) => arg !== "--")) {
  if (service !== "control" && service !== "gateway") {
    throw new Error(
      "Usage: deno task test:schemathesis -- [control] [gateway]",
    );
  }
  services.add(service);
}

async function listen(fetch: Fetch): Promise<RunningServer> {
  return await new Promise((resolve, reject) => {
    const listener = serve(
      { fetch, hostname: "127.0.0.1", port: 0 },
      (address) => {
        resolve({
          listener,
          url: `http://127.0.0.1:${address.port}`,
        });
      },
    );
    listener.once("error", reject);
  });
}

async function close(listener: ServerType): Promise<void> {
  const closed = new Promise<void>((resolve, reject) => {
    listener.close((error) => error ? reject(error) : resolve());
  });
  if ("closeAllConnections" in listener) listener.closeAllConnections();
  await closed;
}

async function startControl(root: string): Promise<ControlServer> {
  const db = openDatabase(":memory:");
  const api = await server(db, {
    artifactsDirectory: join(root, "control-artifacts"),
    gatewayUrl: "http://127.0.0.1:1",
    routesDirectory: join(root, "control-routes"),
    initialDomains: {
      origin: new URL(origin).host,
      domain: "apps.example.com",
    },
    secret: randomBytes(48).toString("hex"),
    bootstrap: () => account,
  });
  const running = await listen(api.fetch);

  return { ...running, db };
}

async function sessionCookie(url: string) {
  const login = await fetch(url + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(account),
  });
  if (login.status !== 200) throw new Error("Control test login failed");
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  if (!cookie) throw new Error("Missing Control test session cookie");

  return {
    header: cookie,
    value: cookie.slice(cookie.indexOf("=") + 1),
  };
}

async function deployToken(url: string, cookie: string): Promise<string> {
  const created = await fetch(url + "/v1/apps/schemathesis/token?create=true", {
    method: "POST",
    headers: {
      Origin: origin,
      Cookie: cookie,
      "Idempotency-Key": randomUUIDv7(),
    },
  });
  if (created.status !== 201) {
    throw new Error("Control test token creation failed");
  }
  const result: unknown = await created.json();
  if (
    typeof result !== "object" || result === null || !("token" in result) ||
    typeof result.token !== "string"
  ) {
    throw new Error("Invalid Control test token response");
  }

  return result.token;
}

async function startGateway(root: string): Promise<RunningServer> {
  const routes = join(root, "routes");
  const artifacts = join(root, "artifacts");
  await mkdir(routes);
  await mkdir(join(artifacts, "sha256"), { recursive: true });
  const files = await storage(manifest(), { routes, artifacts });
  const env: Bindings = {
    routes: files.routes,
    artifacts: files.artifacts,
    loader: workerLoader(({ mainModule, modules }) => {
      if (modules[mainModule] !== bundle) {
        throw new Error("Unknown fixture bundle");
      }
      return createApplication().fetch;
    }),
  };

  return await listen((request) => gateway.fetch(request, env));
}

async function test(
  service: Service,
  environment: Record<string, string>,
  ...filters: string[]
): Promise<void> {
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn("uvx", [
      "--from",
      "schemathesis==4.36.5",
      "schemathesis",
      "--config-file",
      "schemathesis.toml",
      "run",
      `packages/api/generated/${service}.openapi.yaml`,
      ...filters,
    ], {
      env: { ...process.env, ...environment },
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", resolve);
  });
  if (code !== 0) throw new Error(`Schemathesis failed for ${service}`);
}

let control: ControlServer | undefined;
let gatewayServer: RunningServer | undefined;

async function stopControl(): Promise<void> {
  const running = control;
  if (!running) return;
  control = undefined;
  await close(running.listener);
  running.db.$client.close();
}

function controlEnvironment(
  url: string,
  token: string,
  cookie: string,
): Record<string, string> {
  return {
    CONTROL_API_URL: url,
    GATEWAY_API_URL: "http://127.0.0.1:1",
    REGULIK_DEPLOY_TOKEN: token,
    REGULIK_SESSION_COOKIE: cookie,
  };
}

const root = await mkdtemp(join(tmpdir(), "regulik-schemathesis-"));
try {
  if (services.size === 0 || services.has("control")) {
    const running = await startControl(root);
    control = running;
    const session = await sessionCookie(running.url);
    const environment = controlEnvironment(
      running.url,
      await deployToken(running.url, session.header),
      session.value,
    );
    await test(
      "control",
      environment,
      "--exclude-path-regex",
      "^/api/auth/(sign-in/email|sign-out)$",
    );

    for (const path of ["/api/auth/sign-out", "/api/auth/sign-in/email"]) {
      await stopControl();
      const running = await startControl(root);
      control = running;
      const session = await sessionCookie(running.url);
      const environment = controlEnvironment(
        running.url,
        "unused",
        session.value,
      );
      await test("control", environment, "--include-path", path);
    }
  }

  if (services.size === 0 || services.has("gateway")) {
    gatewayServer = await startGateway(root);
    await test("gateway", {
      CONTROL_API_URL: "http://127.0.0.1:1",
      GATEWAY_API_URL: gatewayServer.url,
      REGULIK_DEPLOY_TOKEN: "unused",
      REGULIK_SESSION_COOKIE: "unused",
    });
  }
} finally {
  await stopControl();
  if (gatewayServer) await close(gatewayServer.listener);
  await rm(root, { recursive: true, force: true });
}
