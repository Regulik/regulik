import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { randomBytes } from "node:crypto";
import { expect, test as base } from "vitest";
import { createApplicationRepository } from "../../../apps/control/src/composition.ts";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

const origin = "https://deploy.example.com";
const account = { email: "admin@example.com", password: "test-password-m2" };

const test = base.extend<{
  control: {
    db: ReturnType<typeof openDatabase>;
    api: Awaited<ReturnType<typeof server>>;
  };
}>({
  control: async ({ task: _task }, use) => {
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
      bootstrap: () => account,
    });

    await use({ db, api });
  },
});

function signIn(
  api: Awaited<ReturnType<typeof server>>,
  body: string,
  contentType = "application/json",
) {
  return api.request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": contentType, origin },
    body,
  });
}

test("sign-in rejects an oversized body", async ({ control: { api } }) => {
  // Arrange
  const body = JSON.stringify({ ...account, extra: "a".repeat(16 * 1024) });

  // Act
  const response = await signIn(api, body);

  // Assert
  expect(response.status).toBe(413);
  expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
});

test("sign-out rejects an oversized body without a session", async ({ control }) => {
  // Arrange
  const body = JSON.stringify({ extra: "a".repeat(20 * 1024) });

  // Act
  const response = await control.api.request(origin + "/api/auth/sign-out", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body,
  });

  // Assert
  expect(response.status).toBe(413);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
});

test.for([
  "null",
  "[]",
  JSON.stringify({ email: account.email, password: 1 }),
  JSON.stringify({ email: "a".repeat(255), password: account.password }),
  JSON.stringify({ email: account.email, password: "a".repeat(129) }),
])("sign-in rejects malformed credentials %#", async (body, { control }) => {
  // Arrange
  const { api } = control;

  // Act
  const response = await signIn(api, body);

  // Assert
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
});

test("sign-in requires a JSON content type", async ({ control: { api } }) => {
  // Arrange
  const body = JSON.stringify(account);

  // Act
  const response = await signIn(api, body, "text/plain");

  // Assert
  expect(response.status).toBe(415);
});

test("a corrupted application row is not served", ({ control: { db } }) => {
  // Arrange
  db.$client.prepare(`
    INSERT INTO applications (id, name, created_at)
    VALUES ('app_1', 'demo', 0)
  `).run();
  db.$client.prepare(`
    INSERT INTO domain_bindings (id, application_id, hostname, kind, state, revision, created_at)
    VALUES ('app_1', 'app_1', 'not a hostname', 'primary', 'pending', 0, 0)
  `).run();
  const repository = createApplicationRepository(db);

  // Act
  const list = () => repository.list();

  // Assert
  expect(list).toThrow();
});
