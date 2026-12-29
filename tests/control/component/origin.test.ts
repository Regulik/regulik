import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { randomBytes, randomUUIDv7 } from "node:crypto";
import { expect, test as base } from "vitest";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

const origin = "https://deploy.example.com";

// Better Auth limits sign-ins per client address across the whole process.
let clients = 0;

const test = base.extend<{
  operator: {
    api: Awaited<ReturnType<typeof server>>;
    db: ReturnType<typeof openDatabase>;
    cookie: string;
  };
}>({
  operator: async ({ task: _task }, use) => {
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const account = {
      email: "admin@example.com",
      password: "test-password-m2",
    };
    const api = await server(db, {
      artifactsDirectory: unusedArtifacts,
      gatewayUrl: unusedGateway,
      routesDirectory: "/dev/null/routes",
      initialDomains: {
        origin: new URL(origin).host,
        domain: "apps.example.com",
      },
      secret: randomBytes(48).toString("hex"),
      bootstrap: () => account,
    });

    const login = await api.request(origin + "/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Forwarded-For": "10.0.0." + ++clients,
        origin,
      },
      body: JSON.stringify(account),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    if (!login.ok || !cookie) throw new Error("Operator login failed");

    await use({ api, db, cookie });
  },
});

function snapshot(db: ReturnType<typeof openDatabase>) {
  return ["session", "applications", "installation"].map((table) =>
    db.$client.prepare(`SELECT * FROM "${table}"`).all()
  );
}

const mutations = [
  { method: "PATCH", path: "/v1/installation" },
  { method: "POST", path: "/v1/apps/demo/token?create=true" },
  { method: "POST", path: "/v1/apps/demo/token/rotate" },
  { method: "POST", path: "/v1/apps/demo/deploy?create=true" },
  { method: "POST", path: "/api/auth/sign-out" },
];

test.for(mutations)(
  "$method $path without Origin is rejected and changes nothing",
  async ({ method, path }, { operator }) => {
    // Arrange
    const headers = {
      cookie: operator.cookie,
      "Idempotency-Key": randomUUIDv7(),
    };
    const before = snapshot(operator.db);

    // Act
    const response = await operator.api.request(origin + path, {
      method,
      headers,
    });

    // Assert
    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(snapshot(operator.db)).toEqual(before);
  },
);

test.for([
  ...mutations,
  { method: "GET", path: "/v1/apps" },
  { method: "GET", path: "/v1/installation" },
  { method: "GET", path: "/api/auth/get-session" },
])(
  "$method $path from an application origin is rejected",
  async ({ method, path }, { operator }) => {
    // Arrange
    const headers = {
      cookie: operator.cookie,
      origin: "https://demo.apps.example.com",
      "Idempotency-Key": randomUUIDv7(),
    };
    const before = snapshot(operator.db);

    // Act
    const response = await operator.api.request(origin + path, {
      method,
      headers,
    });

    // Assert
    expect(response.status).toBe(403);
    expect(snapshot(operator.db)).toEqual(before);
  },
);

test.for(["/v1/apps", "/v1/installation", "/api/auth/get-session"])(
  "GET %s is allowed without Origin",
  async (path, { operator }) => {
    // Arrange
    const headers = { cookie: operator.cookie };

    // Act
    const response = await operator.api.request(origin + path, { headers });

    // Assert
    expect(response.status).toBe(200);
  },
);
