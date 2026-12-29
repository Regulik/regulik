import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { randomBytes } from "node:crypto";
import { expect, test as base } from "vitest";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";

const origin = "https://deploy.example.com";

// Each login needs its own address to stay under the sign-in rate limit.
let clientCounter = 0;

const test = base.extend<{
  patch: (body: unknown) => Promise<Response>;
}>({
  patch: async ({ task: _task }, use) => {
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
        "X-Forwarded-For": "192.0.2." + ++clientCounter,
        origin,
      },
      body: JSON.stringify(account),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0];
    if (!login.ok || !cookie) throw new Error("Operator login failed");

    await use(async (body) =>
      await api.request(origin + "/v1/installation", {
        method: "PATCH",
        headers: { cookie, origin, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    );
  },
});

const longDomain = ["a", "b", "c"].map((label) => label.repeat(63)).join(".") +
  "." + "d".repeat(56);

test.for([
  null,
  [],
  { revision: 0 },
  { revision: 1, unknown: true },
  { revision: 1, controlOrigin: 5 },
  { revision: 1, applicationsDomain: 5 },
  { revision: 1, applicationsDomain: null },
  { revision: 1, controlOrigin: "https://deploy.example.com" },
  { revision: 1, controlOrigin: "bad/", applicationsDomain: "Bad_Domain" },
  { revision: 0, applicationsDomain: "Bad_Domain" },
])("rejects malformed settings %j", async (body, { patch }) => {
  // Arrange
  const input = body;

  // Act
  const response = await patch(input);

  // Assert
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
});

test.for(["Bad_Domain", "localhost", longDomain])(
  "rejects applications domain %s",
  async (applicationsDomain, { patch }) => {
    // Arrange
    const input = { applicationsDomain, revision: 1 };

    // Act
    const response = await patch(input);

    // Assert
    expect(response.status).toBe(422);
    expect(await response.json()).toMatchObject({
      code: "INSTALLATION_DOMAIN_INVALID",
    });
  },
);
