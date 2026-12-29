import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { randomBytes } from "node:crypto";
import { expect, test as base, vi } from "vitest";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { authError } from "../../../apps/control/src/operator/infra/route/auth-error.ts";
import { server } from "../../../apps/control/src/server.ts";

const origin = "https://deploy.example.com";
const test = base.extend<{ api: Awaited<ReturnType<typeof server>> }>({
  api: async ({ task: _task }, use) => {
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const api = await server(db, {
      artifactsDirectory: unusedArtifacts,
      gatewayUrl: unusedGateway,
      routesDirectory: "/dev/null/routes",
      initialDomains: {
        origin: new URL(origin).host,
        domain: "apps.example.com",
      },
      secret: randomBytes(48).toString("hex"),
      bootstrap: () => ({
        email: "admin@example.com",
        password: "test-password-m2",
      }),
    });

    await use(api);
  },
});

test.for([
  {
    path: "/unknown",
    method: "GET",
    status: 404,
    code: "ENDPOINT_NOT_FOUND",
    statusCode: "NOT_FOUND",
  },
  {
    path: "/api/auth/get-session",
    method: "GET",
    status: 401,
    code: "UNAUTHORIZED",
    statusCode: "UNAUTHORIZED",
  },
  {
    path: "/v1/apps",
    method: "GET",
    status: 401,
    code: "UNAUTHORIZED",
    statusCode: "UNAUTHORIZED",
  },
  {
    path: "/v1/deploy",
    method: "GET",
    status: 404,
    code: "ENDPOINT_NOT_FOUND",
    statusCode: "NOT_FOUND",
  },
  {
    path: "/v1/deploy",
    method: "POST",
    status: 401,
    code: "UNAUTHORIZED",
    statusCode: "UNAUTHORIZED",
  },
  {
    path: "/v1/deploy?name=demo",
    method: "POST",
    status: 400,
    code: "UNEXPECTED_PARAMETERS",
    statusCode: "BAD_REQUEST",
  },
])(
  "$method $path returns a non-cacheable JSON error",
  async ({ path, method, status, code, statusCode }, { api }) => {
    // Arrange
    const url = origin + path;

    // Act
    const response = await api.request(url, { method });

    // Assert
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      code,
      statusCode,
      message: expect.any(String),
    });
  },
);

test("malformed deploy authorization keeps the control error contract", async ({ api }) => {
  // Arrange
  const headers = { Authorization: "Basic credentials" };

  // Act
  const response = await api.request(origin + "/v1/deploy", {
    method: "POST",
    headers,
  });

  // Assert
  expect(response.status).toBe(401);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code: "UNAUTHORIZED",
    statusCode: "UNAUTHORIZED",
    message: "Authentication is missing or invalid.",
  });
});

test("failed login does not expose Better Auth diagnostics", async ({ api }) => {
  // Arrange
  const body = JSON.stringify({
    email: "admin@example.com",
    password: "wrong-password",
  });

  // Act
  const response = await api.request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body,
  });

  // Assert
  expect(response.status).toBe(401);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code: "UNAUTHORIZED",
    statusCode: "UNAUTHORIZED",
    message: "Authentication is missing or invalid.",
  });
});

test("unexpected exceptions are logged privately", async ({ api }) => {
  // Arrange
  const failure = new Error("private details");
  api.get("/failure", () => {
    throw failure;
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  using _restore = { [Symbol.dispose]: () => log.mockRestore() };

  // Act
  const response = await api.request(origin + "/failure");

  // Assert
  expect(response.status).toBe(500);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code: "INTERNAL_ERROR",
    statusCode: "INTERNAL_SERVER_ERROR",
    message: "An unexpected control plane error occurred.",
  });
  expect(log).toHaveBeenCalledWith(expect.any(String), failure);
});

base(
  "rate limiting preserves retry and cookie headers without exposing the provider body",
  async () => {
    // Arrange
    const headers = new Headers({ "Retry-After": "60", "X-Retry-After": "10" });
    headers.append("Set-Cookie", "session=; Max-Age=0; Secure; HttpOnly");
    headers.append("Set-Cookie", "state=; Max-Age=0; Secure; HttpOnly");
    const limited = new Response("provider details", { status: 429, headers });

    // Act
    const response = await authError(limited);

    // Assert
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.getSetCookie()).toEqual(headers.getSetCookie());
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests. Try again later.",
      statusCode: "TOO_MANY_REQUESTS",
    });
  },
);

test("Control returns Retry-After when Better Auth limits login attempts", async ({ api }) => {
  // Arrange
  const login = () =>
    api.request(origin + "/api/auth/sign-in/email", {
      method: "POST",
      headers: {
        origin,
        "Content-Type": "application/json",
        "X-Forwarded-For": "192.0.2.240",
      },
      body: JSON.stringify({
        email: "admin@example.com",
        password: "wrong-password",
      }),
    });
  for (let attempt = 0; attempt < 3; attempt++) {
    const denied = await login();
    expect(denied.status).toBe(401);
    await denied.body?.cancel();
  }

  // Act
  const limited = await login();

  // Assert
  expect(limited.status).toBe(429);
  expect(limited.headers.get("Retry-After")).toMatch(/^[1-9][0-9]*$/);
  expect(limited.headers.has("X-Retry-After")).toBe(false);
  expect(await limited.json()).toMatchObject({ code: "TOO_MANY_REQUESTS" });
});
