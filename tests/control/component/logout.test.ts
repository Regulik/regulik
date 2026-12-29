import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { randomBytes } from "node:crypto";
import { expect, test as base } from "vitest";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

import { releaseHeaders } from "../support/release.ts";

const origin = "https://deploy.example.com";

let loginIp = 0;

const test = base.extend<{
  session: {
    db: ReturnType<typeof openDatabase>;
    uploadDuringLogout: (
      path: string,
      method: string,
      type: string,
      payload: string,
    ) => Promise<Response>;
    logout: () => Promise<Response>;
    list: () => Promise<Response>;
  };
}>({
  session: async ({ task: _task }, use) => {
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
        origin,
        "x-forwarded-for": `192.0.2.${++loginIp}`,
      },
      body: JSON.stringify(account),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    if (!login.ok || !cookie) throw new Error("Operator login failed");

    const headers = { cookie, origin };
    const logout = async () =>
      await api.request(origin + "/api/auth/sign-out", {
        method: "POST",
        headers,
      });

    await use({
      db,
      logout,
      uploadDuringLogout: async (path, method, type, payload) => {
        // Disable prefetch so logout starts only when the handler reads the body.
        const body = new ReadableStream<Uint8Array>({
          async pull(controller) {
            expect((await logout()).status).toBe(200);
            controller.enqueue(new TextEncoder().encode(payload));
            controller.close();
          },
        }, { highWaterMark: 0 });
        const init = {
          method,
          headers: { ...headers, ...releaseHeaders(), "Content-Type": type },
          body,
          duplex: "half" as const,
        };

        return await api.request(origin + path, init);
      },
      list: async () => await api.request(origin + "/v1/apps", { headers }),
    });
  },
});

test("logout reports unavailable when SQLite refuses session deletion", async ({ session }) => {
  // Arrange
  session.db.$client.exec("PRAGMA query_only = ON");

  // Act
  const response = await session.logout();

  // Assert
  expect((await session.list()).status).toBe(200);
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ code: "AUTH_UNAVAILABLE" });
  expect(response.headers.has("set-cookie")).toBe(false);
});

test("successful logout revokes the original cookie", async ({ session }) => {
  // Arrange
  expect((await session.list()).status).toBe(200);

  // Act
  const response = await session.logout();

  // Assert
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
  expect((await session.list()).status).toBe(401);
});

test("replaying logout after a lost response keeps the old cookie revoked", async ({ session }) => {
  // Arrange
  await session.logout();

  // Act
  const response = await session.logout();

  // Assert
  expect(response.status).toBe(200);
  expect((await session.list()).status).toBe(401);
});

test("logout during PATCH prevents a Control origin change", async ({ session }) => {
  // Arrange
  const change = JSON.stringify({
    controlOrigin: "other.example.com",
    revision: 1,
  });

  // Act
  const response = await session.uploadDuringLogout(
    "/v1/installation",
    "PATCH",
    "application/json",
    change,
  );

  // Assert
  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(
    session.db.$client.prepare(
      "SELECT control_origin, revision FROM installation",
    ).get(),
  )
    .toEqual({ control_origin: new URL(origin).host, revision: 1 });
});

test("logout during deploy prevents application registration", async ({ session }) => {
  // Arrange
  const path = "/v1/apps/demo/deploy?create=true";

  // Act
  const response = await session.uploadDuringLogout(
    path,
    "POST",
    "application/javascript",
    "export default {}",
  );

  // Assert
  expect(response.status).toBe(401);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(session.db.$client.prepare("SELECT name FROM applications").all())
    .toEqual([]);
});
