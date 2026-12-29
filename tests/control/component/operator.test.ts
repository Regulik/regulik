import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { domain } from "../support/domain.ts";
import { expect, test } from "vitest";
import { randomBytes, randomUUIDv7 } from "node:crypto";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as v from "valibot";
import {
  applicationName,
  operationKey,
} from "../../../packages/contracts/application.ts";
import {
  createApplicationRepository,
  createArtifactService,
  createPublicationService,
  createReleaseService,
} from "../../../apps/control/src/composition.ts";
import { ApplicationService } from "../../../apps/control/src/applications/service/application-service.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { server } from "../../../apps/control/src/server.ts";

test("a bootstrapped operator can issue a token after restart", async () => {
  // Arrange
  await using directory = await mkdtempDisposable(
    join(tmpdir(), "regulik-operator-"),
  );
  const path = join(directory.path, "control.db");

  const origin = "https://deploy.example.com";
  const account = { email: "admin@example.com", password: "test-password-m2" };
  const config = {
    initialDomains: {
      origin: new URL(origin).host,
      domain: "apps.example.com",
    },
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret: randomBytes(48).toString("hex"),
    bootstrap: () => account,
  };

  {
    const initial = openDatabase(path);
    using _closeInitial = { [Symbol.dispose]: () => initial.$client.close() };
    await server(initial, config);
  }

  // Act
  const reopened = openDatabase(path);
  using _closeReopened = { [Symbol.dispose]: () => reopened.$client.close() };
  const api = await server(reopened, {
    ...config,
    bootstrap() {
      throw new Error("Repeated bootstrap");
    },
  });
  const login = await api.request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", origin },
    body: JSON.stringify(account),
  });
  const cookie = login.headers.get("set-cookie") ?? "";

  const response = await api.request(
    origin + "/v1/apps/example/token?create=true",
    {
      method: "POST",
      headers: {
        "Idempotency-Key": randomUUIDv7(),
        cookie: cookie.split(";")[0] ?? "",
        origin,
      },
    },
  );

  // Assert
  expect(login.status).toBe(200);
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=Strict/i);
  expect(cookie).toMatch(/; Secure/i);
  expect(response.status).toBe(201);
});

test.for([null, "user"])(
  "denies token issuance after changing the operator role to %s",
  async (role) => {
    // Arrange
    const db = openDatabase(":memory:");
    using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
    const origin = "https://deploy.example.com";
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
      headers: { "Content-Type": "application/json", origin },
      body: JSON.stringify(account),
    });
    const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
    db.$client.prepare('UPDATE "user" SET role = ? WHERE email = ?').run(
      role,
      account.email,
    );
    const session = await api.request(origin + "/api/auth/get-session", {
      headers: { cookie, origin },
    });

    // Act
    const response = await api.request(
      origin + "/v1/apps/example/token?create=true",
      {
        method: "POST",
        headers: { cookie, origin, "Idempotency-Key": randomUUIDv7() },
      },
    );

    // Assert
    expect(session.status).toBe(200);
    expect(response.status).toBe(401);
  },
);

test.for([
  "demo.apps.example.com",
  "demo.apps.example.com:8443",
  "demo.apps.example.com.",
  "apps.example.com",
])("rejects overlapping control origin %s before bootstrap", async (origin) => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };

  // Act
  const startup = server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    initialDomains: { origin, domain: "apps.example.com" },
    secret: randomBytes(48).toString("hex"),
    bootstrap() {
      throw new Error("Unexpected bootstrap");
    },
  });

  // Assert
  await expect(startup).rejects.toThrow(
    "Control hostname overlaps application domain",
  );
});

test("changing the application domain cannot repurpose a registered hostname", async () => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  new ApplicationService(
    createApplicationRepository(db),
    domain("old.example.com"),
    {
      artifacts: createArtifactService(db, unusedArtifacts),
      releases: createReleaseService(db, unusedGateway),
      publication: createPublicationService(
        db,
        "/dev/null/routes",
        unusedGateway,
      ),
    },
  ).createToken(
    v.parse(applicationName, "demo"),
    true,
    v.parse(operationKey, randomUUIDv7()),
  );

  // Act
  const startup = server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    initialDomains: {
      origin: "demo.old.example.com",
      domain: "apps.example.com",
    },
    secret: randomBytes(48).toString("hex"),
    bootstrap() {
      throw new Error("Unexpected bootstrap");
    },
  });

  // Assert
  await expect(startup).rejects.toThrow(
    "Control hostname belongs to an existing application",
  );
});
