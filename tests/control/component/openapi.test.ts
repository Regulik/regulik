import { unusedGateway } from "../support/artifacts.ts";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUIDv7 } from "node:crypto";
import { expect, test as base } from "vitest";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { contract } from "../../support/openapi.ts";
import { releaseHeaders } from "../support/release.ts";

const control = contract("control");
const origin = "https://deploy.example.com";
const account = { email: "admin@example.com", password: "test-password-m2" };

const test = base.extend<{
  api: Awaited<ReturnType<typeof server>>;
  login: Response;
  session: { cookie: string; origin: string };
}>({
  api: async ({ task: _task }, use) => {
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    await using artifacts = await mkdtempDisposable(
      join(tmpdir(), "artifacts-"),
    );
    await use(
      await server(db, {
        artifactsDirectory: artifacts.path,
        gatewayUrl: unusedGateway,
        routesDirectory: "/dev/null/routes",
        initialDomains: {
          origin: new URL(origin).host,
          domain: "apps.example.com",
        },
        secret: randomBytes(48).toString("hex"),
        bootstrap: () => account,
      }),
    );
  },
  login: async ({ api, task }, use) => {
    // Each fixture has an independent Better Auth rate-limit bucket.
    const login = await api.request(origin + "/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        "X-Forwarded-For": "192.0.2." + (task.file.tasks.indexOf(task) + 1),
      },
      body: JSON.stringify(account),
    });
    expect(login.status).toBe(200);
    await use(login);
  },
  session: async ({ login }, use) => {
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    if (!cookie) throw new Error("Missing session cookie");
    await use({ cookie, origin });
  },
});

test("Control paths and methods match OpenAPI", ({ api }) => {
  // Arrange
  const routes = api.routes;

  // Act
  const registered = routes.map(({ method, path }) => ({ method, path }));

  // Assert
  control.routes(registered);
});

test("Control login accepts the documented body and returns a secure cookie", async ({ login }) => {
  // Arrange
  const url = "/api/auth/sign-in/email";

  // Act
  const cookies = login.headers.getSetCookie();

  // Assert
  control.body(url, account);
  expect(
    cookies.some((cookie) =>
      cookie.startsWith("__Secure-better-auth.session_token=")
    ),
  ).toBe(true);
  await control.response("post", url, login);
});

test.for(
  [
    ["get", "/health"],
    ["get", "/api/auth/get-session"],
    ["post", "/api/auth/sign-out"],
    ["get", "/v1/apps"],
    ["get", "/v1/apps/{name}"],
    ["post", "/v1/apps/{name}/token/rotate"],
    ["post", "/v1/apps/{name}/token"],
    ["post", "/v1/apps/{name}/deploy"],
    ["post", "/v1/deploy"],
  ] as const,
)(
  "Control %s %s responds according to OpenAPI",
  async ([method, path], { api, session }) => {
    // Arrange
    const created = await api.request(
      origin + "/v1/apps/demo/token?create=true",
      {
        method: "POST",
        headers: { ...session, "Idempotency-Key": randomUUIDv7() },
      },
    );
    expect(created.status).toBe(201);
    const { token } = await created.json();
    const deploy = path.endsWith("/deploy");
    const publicDeploy = path === "/v1/deploy";
    const create = path.endsWith("/token");
    const url = origin + path.replace("{name}", create ? "another" : "demo") +
      (create ? "?create=true" : "");

    // Act
    const response = await api.request(url, {
      method: method.toUpperCase(),
      headers: {
        ...(publicDeploy ? { Authorization: "Bearer " + token } : session),
        ...(deploy
          ? { ...releaseHeaders(), "Content-Type": "application/javascript" }
          : {}),
        ...(path.includes("/token")
          ? { "Idempotency-Key": randomUUIDv7() }
          : {}),
        ...(path.endsWith("/rotate") ? { "X-Token-Generation": "1" } : {}),
      },
      ...(deploy ? { body: "export default {}" } : {}),
    });

    // Assert
    expect(response.status).toBe(deploy ? 503 : create ? 201 : 200);
    await control.response(method, path, response);
  },
);

test.for(["/v1/apps/{name}/token", "/v1/apps/{name}/deploy"])(
  "Control documents the error for duplicate create parameters on %s",
  async (path, { api, session }) => {
    // Arrange
    const url = origin + path.replace("{name}", "demo") +
      "?create=true&create=false";

    // Act
    const response = await api.request(url, {
      method: "POST",
      headers: {
        ...session,
        "Idempotency-Key": randomUUIDv7(),
        "Content-Type": "application/javascript",
      },
    });

    // Assert
    expect(response.status).toBe(400);
    await control.response("post", path, response);
  },
);

test.for(["/v1/apps/{name}/deploy", "/v1/deploy"].flatMap((path) => [
  { path, size: 0, status: 422 },
  { path, size: 1_000_001, status: 413 },
]))(
  "Control documents HTTP $status for a $size-byte bundle on $path",
  async ({ path, size, status }, { api, session }) => {
    // Arrange
    const headers = new Headers({
      ...releaseHeaders(),
      "Content-Type": "application/javascript",
    });
    if (path === "/v1/deploy") {
      const created = await api.request(
        origin + "/v1/apps/demo/token?create=true",
        {
          method: "POST",
          headers: { ...session, "Idempotency-Key": randomUUIDv7() },
        },
      );
      const { token } = await created.json();
      headers.set("Authorization", "Bearer " + token);
    } else {
      headers.set("Cookie", session.cookie);
      headers.set("Origin", session.origin);
    }

    // Act
    const response = await api.request(
      origin + path.replace("{name}", "demo"),
      {
        method: "POST",
        headers,
        ...(size ? { body: new Uint8Array(size) } : {}),
      },
    );

    // Assert
    expect(response.status).toBe(status);
    await control.response("post", path, response);
  },
);

test("Control documents the error for a session request without Origin", async ({ api, session }) => {
  // Arrange
  const path = "/v1/apps/{name}/token";

  // Act
  const response = await api.request(
    origin + "/v1/apps/demo/token?create=true",
    {
      method: "POST",
      headers: { cookie: session.cookie, "Idempotency-Key": randomUUIDv7() },
    },
  );

  // Assert
  expect(response.status).toBe(403);
  await control.response("post", path, response);
});

test("Control rejects an unauthenticated request with the documented error", async ({ api }) => {
  // Arrange
  const path = "/v1/apps";

  // Act
  const response = await api.request(origin + path);

  // Assert
  expect(response.status).toBe(401);
  await control.response("get", path, response);
});

test("Better Auth accepts valid credentials with an extra field", async ({ api }) => {
  // Arrange
  const path = "/api/auth/sign-in/email";
  const credentials = { ...account, extra: true };

  // Act
  const response = await api.request(origin + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify(credentials),
  });

  // Assert
  expect(response.status).toBe(200);
  control.body(path, credentials);
  await control.response("post", path, response);
});

test.for(["{", JSON.stringify({ password: account.password })])(
  "invalid login body %#: no credentials in the error",
  async (body, { api }) => {
    // Arrange
    const path = "/api/auth/sign-in/email";

    // Act
    const response = await api.request(origin + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", origin },
      body,
    });

    // Assert
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.clone().text()).not.toContain(account.password);
    await control.response("post", path, response);
  },
);

test("Installation API responses match OpenAPI", async ({ api, session }) => {
  // Arrange
  const url = "/v1/installation";

  // Act
  const current = await api.request(origin + url, { headers: session });
  const updated = await api.request(origin + url, {
    method: "PATCH",
    headers: { ...session, "Content-Type": "application/json" },
    body: JSON.stringify({
      applicationsDomain: "apps-next.example.com",
      revision: 1,
    }),
  });

  // Assert
  expect(current.status).toBe(200);
  expect(updated.status).toBe(200);
  await control.response("get", url, current);
  await control.response("patch", url, updated);
});
