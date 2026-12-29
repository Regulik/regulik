import { randomBytes, randomUUIDv7 } from "node:crypto";
import { expect } from "vitest";
import * as v from "valibot";
import {
  createArtifactService,
  createPublicationService,
} from "../../../apps/control/src/composition.ts";
import { createArtifact } from "../../../apps/control/src/artifacts/service/artifact.ts";
import { operationKey } from "../../../packages/contracts/application.ts";
import {
  initialRevision,
  routeManifest,
} from "../../../packages/contracts/route-manifest.ts";
import { server } from "../../../apps/control/src/server.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { it } from "../../gateway/support/fixtures/integration.ts";
import { contract } from "../../support/openapi.ts";

const origin = "https://deploy.example.com";
const account = { email: "admin@example.com", password: "test-password-m3" };

function worker(version: string): string {
  return `export default { fetch() { return new Response("${version}") } }`;
}

it("recovery confirms a publication made while the Gateway API was down", async ({ gateway, directories }) => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  db.$client.exec(
    "INSERT INTO applications (id, name) VALUES ('app_demo', 'demo')",
  );
  const artifact = createArtifact(new TextEncoder().encode(worker("v1")));
  await createArtifactService(db, directories.artifacts).save(artifact);
  db.$client.prepare(
    "INSERT INTO releases (id, application_id, artifact_hash, compatibility_date, compatibility_flags, validation_status, created_at) VALUES ('rel_a', 'app_demo', ?, '2026-12-01', '[]', 'validated', 0)",
  ).run(artifact.hash);
  const { entries } = routeManifest;
  const offline = createPublicationService(
    db,
    directories.routes,
    "http://127.0.0.1:1",
  );
  const key = v.parse(operationKey, randomUUIDv7());
  offline.begin({
    key,
    applicationId: v.parse(entries.applicationId, "app_demo"),
    request: {
      kind: "deploy",
      artifactHash: artifact.hash,
      compatibilityDate: "2026-12-01",
    },
  });
  const pending = await offline.publish(key, {
    applicationId: v.parse(entries.applicationId, "app_demo"),
    hostname: v.parse(entries.hostname, "demo.apps.example.com"),
    applicationRevision: initialRevision,
    releaseId: v.parse(entries.releaseId, "rel_a"),
    artifactHash: artifact.hash,
    compatibilityDate: "2026-12-01",
    compatibilityFlags: [],
  });

  // Act
  await createPublicationService(db, directories.routes, gateway.internalUrl)
    .recover();

  // Assert
  expect(pending.kind).toBe("pending");
  expect(db.$client.prepare("SELECT status FROM deployments").pluck().all())
    .toEqual(["applied"]);
});

it("Gateway serves each published release without a restart", async ({ gateway, directories }) => {
  // Arrange
  const db = openDatabase(":memory:");
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  const api = await server(db, {
    artifactsDirectory: directories.artifacts,
    gatewayUrl: gateway.internalUrl,
    routesDirectory: directories.routes,
    initialDomains: {
      origin: new URL(origin).host,
      domain: "apps.example.com",
    },
    secret: randomBytes(48).toString("hex"),
    bootstrap: () => account,
  });
  const login = await api.request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(account),
  });
  const cookie = login.headers.get("set-cookie")?.split(";")[0] ?? "";
  const deploy = (version: string) =>
    api.request(origin + "/v1/apps/demo/deploy?create=true", {
      method: "POST",
      headers: {
        cookie,
        origin,
        "Content-Type": "application/javascript",
        "Idempotency-Key": randomUUIDv7(),
        "X-Compatibility-Date": "2026-12-01",
      },
      body: worker(version),
    });
  const first = await deploy("v1");
  const before = await gateway.send("demo.apps.example.com");

  // Act
  const second = await deploy("v2");
  const after = await gateway.send("demo.apps.example.com");

  // Assert
  expect([first.status, second.status]).toEqual([201, 201]);
  expect([before.text, after.text]).toEqual(["v1", "v2"]);
  const status = await api.request(origin + "/v1/apps/demo", {
    headers: { cookie, origin },
  });
  expect(await status.json()).toMatchObject({ status: "ready", revision: 2 });
  await contract("control").response("post", "/v1/apps/{name}/deploy", second);
});
