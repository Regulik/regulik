import { contract } from "../../support/openapi.ts";
import * as v from "valibot";
import {
  controlOrigin as originSchema,
  originUrl,
} from "../../../apps/control/src/shared/domain/origin.ts";
import { domain } from "../support/domain.ts";
import { releaseHeaders } from "../support/release.ts";
import { randomUUIDv7 } from "node:crypto";
import { mkdtempDisposable } from "node:fs/promises";
import { Hono } from "hono";
import { expect, test as base } from "vitest";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PublicationService } from "../../../apps/control/src/deployments/service/publication-service.ts";
import { SqliteDeploymentRepository } from "../../../apps/control/src/deployments/infra/repo/sqlite.ts";
import { FileRouteStorage } from "../../../apps/control/src/deployments/infra/storage/route-files.ts";
import { SqliteUnitOfWork } from "../../../apps/control/src/shared/infra/persistence/unit-of-work.ts";
import { ReleaseService } from "../../../apps/control/src/releases/service/release-service.ts";
import { SqliteReleaseRepository } from "../../../apps/control/src/releases/infra/repo/sqlite.ts";
import type { ValidationOutcome } from "../../../apps/control/src/releases/domain/release.ts";
import {
  createApplicationRepository,
  createArtifactService,
} from "../../../apps/control/src/composition.ts";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { ApplicationService } from "../../../apps/control/src/applications/service/application-service.ts";
import { applicationRoutes } from "../../../apps/control/src/applications/infra/route/applications.ts";

const controlOrigin = "https://deploy.example.com";
const parsedOrigin = v.parse(originSchema, "deploy.example.com");

function fromApi(application: { createdAt: string }) {
  return { ...application, createdAt: new Date(application.createdAt) };
}

function setup(
  path: string,
  domains = domain("apps.example.com"),
  outcome: ValidationOutcome = { kind: "passed" },
) {
  const db = openDatabase(path);
  const repository = createApplicationRepository(db);
  const artifacts = mkdtempSync(join(tmpdir(), "artifacts-"));
  const apps = new ApplicationService(
    repository,
    domains,
    {
      artifacts: createArtifactService(db, artifacts),
      releases: new ReleaseService(new SqliteReleaseRepository(db), {
        validate: () => Promise.resolve(outcome),
      }),
      publication: new PublicationService({
        unitOfWork: new SqliteUnitOfWork(db),
        deployments: new SqliteDeploymentRepository(db),
        routes: new FileRouteStorage(join(artifacts, "routes")),
        confirmer: {
          confirm: () => Promise.resolve({ kind: "confirmed" }),
        },
        applications: repository,
      }),
    },
  );
  const api = new Hono();
  applicationRoutes(api, apps, {
    controlOriginUrl: () => originUrl(parsedOrigin),
    authenticateSession: (request) =>
      Promise.resolve(
        request.headers.get("Cookie") === "session=test"
          ? { isActive: () => true }
          : undefined,
      ),
  });

  function request(
    path: string,
    method = "GET",
    generation: string | undefined = undefined,
    key: string | null = randomUUIDv7(),
  ) {
    return api.request("/v1/apps" + path, {
      method,
      headers: {
        Cookie: "session=test",
        Origin: controlOrigin,
        ...(key === null ? {} : { "Idempotency-Key": key }),
        ...(generation === undefined
          ? {}
          : { "X-Token-Generation": generation }),
        "Content-Type": "application/javascript",
        "X-Compatibility-Date": "2026-12-01",
      },
      ...(path.includes("/deploy") ? { body: "export default {}" } : {}),
    });
  }

  return {
    apps,
    api,
    artifacts,
    db,
    repository,
    request,
    [Symbol.dispose]() {
      db.$client.close();
      rmSync(artifacts, { recursive: true, force: true });
    },
  };
}

const test = base.extend<{ cloud: ReturnType<typeof setup> }>({
  cloud: async ({ task: _task }, use) => {
    await using cloud = setup(":memory:");
    await use(cloud);
  },
});

base.for(["deploy", "token"])(
  "%s registration holds the SQLite write lock when reading the domain",
  async (operation) => {
    // Arrange
    await using dir = await mkdtempDisposable(join(tmpdir(), "registration-"));
    const path = join(dir.path, "control.db");
    using other = setup(path);
    other.db.$client.pragma("busy_timeout = 0");

    const source = domain("apps.example.com");
    let competingWrite: unknown;
    using cloud = setup(path, {
      applicationsDomain() {
        const current = source.applicationsDomain();
        try {
          other.db.transaction(() => {}, { behavior: "immediate" });
        } catch (error) {
          competingWrite = error;
        }

        return current;
      },
    });

    // Act
    await cloud.request(`/demo/${operation}?create=true`, "POST");

    // Assert
    expect(competingWrite).toMatchObject({ code: "SQLITE_BUSY" });
    expect(cloud.repository.hasHostname("demo.apps.example.com")).toBe(true);
  },
);

test("registration assigns a UUID v7 application ID", async ({ cloud }) => {
  // Arrange
  const path = "/demo/token?create=true";

  // Act
  const response = await cloud.request(path, "POST");

  // Assert
  const { application } = await response.json();
  expect(application.id).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
});

test("registration stores the primary address as a pending binding", async ({ cloud }) => {
  // Arrange
  const path = "/demo/token?create=true";

  // Act
  const response = await cloud.request(path, "POST");

  // Assert
  const { application } = await response.json();
  expect(
    cloud.db.$client.prepare(
      `SELECT application_id, hostname, kind, state, revision FROM domain_bindings`,
    ).get(),
  ).toEqual({
    application_id: application.id,
    hostname: "demo.apps.example.com",
    kind: "primary",
    state: "pending",
    revision: 0,
  });
});

test("application status follows the stored primary binding", async ({ cloud }) => {
  // Arrange
  await cloud.request("/demo/token?create=true", "POST");
  cloud.db.$client.prepare(`UPDATE domain_bindings SET state = 'verified'`)
    .run();

  // Act
  const response = await cloud.request("/demo", "GET");

  // Assert
  expect(await response.json()).toMatchObject({
    url: "https://demo.apps.example.com",
    status: "registered",
    domain: { hostname: "demo.apps.example.com", state: "verified" },
  });
});

test("a pending custom binding reserves its hostname", async ({ cloud }) => {
  // Arrange
  const { application } = await (await cloud.request(
    "/demo/token?create=true",
    "POST",
  )).json();
  cloud.db.$client.prepare(
    `INSERT INTO domain_bindings
      (id, application_id, hostname, kind, state, revision, created_at)
     VALUES (?, ?, ?, 'custom', 'pending', 0, ?)`,
  ).run("binding_1", application.id, "shop.example.com", Date.now());

  // Act
  const reserved = cloud.repository.hasHostname("shop.example.com");

  // Assert
  expect(reserved).toBe(true);
});

test("operator deploy registers once and survives a restart", async () => {
  // Arrange
  const dir = mkdtempSync(join(tmpdir(), "regulik-"));
  try {
    const path = join(dir, "apps.db");
    const initial = await (async () => {
      await using cloud = setup(path);
      await cloud.request("/demo/deploy?create=true", "POST");
      return cloud.apps.list();
    })();

    // Act
    using reopened = setup(path);
    const response = await reopened.request("/demo/deploy", "POST");

    // Assert
    expect(response.status).toBe(200);
    expect(reopened.apps.list()[0]?.id).toBe(initial[0]?.id);
    expect(reopened.apps.list()).toEqual([
      expect.objectContaining({
        status: "ready",
        revision: 1,
        activeReleaseId: expect.any(String),
        url: "https://demo.apps.example.com",
      }),
    ]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("duplicate token creation preserves the first credential", async ({ cloud }) => {
  // Arrange
  const path = "/demo/token?create=true";
  const { token, application } = await (await cloud.request(path, "POST"))
    .json();

  // Act
  const response = await cloud.request(path, "POST");

  // Assert
  expect(response.status).toBe(409);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toMatchObject({
    code: "TOKEN_EXISTS",
    statusCode: "CONFLICT",
  });
  expect(cloud.apps.authenticate(token)).toEqual(fromApi(application));
});

test("rotation immediately revokes only the selected credential", async ({ cloud }) => {
  // Arrange
  const first = await (await cloud.request("/demo/token?create=true", "POST"))
    .json();
  const other = await (await cloud.request("/other/token?create=true", "POST"))
    .json();

  // Act
  const rotated = await (await cloud.request("/demo/token/rotate", "POST", "1"))
    .json();

  // Assert
  expect(cloud.apps.authenticate(first.token)).toBeUndefined();
  expect(cloud.apps.authenticate(rotated.token)).toEqual({
    ...fromApi(first.application),
    tokenGeneration: 2,
  });
  expect(cloud.apps.authenticate(other.token)).toEqual(
    fromApi(other.application),
  );
});

test.for(["token", "deploy"].flatMap((endpoint) =>
  [
    "create=true&create=false",
    "create=false&create=true",
    "create=true&create=true",
    "create=false&create=false",
    "create=",
    "create",
    "create=1",
    "create=TRUE",
  ].map((query) => `/demo/${endpoint}?${query}`)
))(
  "rejects invalid registration permission for %s",
  async (path, { cloud }) => {
    // Arrange
    const { request, apps } = cloud;

    // Act
    const response = await request(path, "POST");

    // Assert
    expect(response.status).toBe(400);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
    expect(apps.list()).toEqual([]);
  },
);

test.for([
  "/demo/token",
  "/demo/deploy",
  "/demo/token?create=false",
  "/demo/deploy?create=false",
  "/demo/token/rotate?create=true",
])(
  "missing app stays absent for %s",
  async (path, { cloud }) => {
    // Arrange
    const { request, apps } = cloud;

    // Act
    const response = await request(path, "POST");

    // Assert
    expect(response.status).toBe(404);
    expect(apps.list()).toEqual([]);
  },
);

test.for(["deploy", "-bad", "UP", "a".repeat(64)])(
  "rejects name %s",
  async (name, { cloud }) => {
    // Arrange
    const path = "/" + name + "/token?create=true";

    // Act
    const response = await cloud.request(path, "POST");

    // Assert
    expect(response.status).toBe(400);
    expect(cloud.apps.list()).toEqual([]);
  },
);

test.for(
  [
    ["/-bad", "GET"],
    ["/-bad/token?create=true", "POST"],
    ["/-bad/token/rotate", "POST"],
    ["/-bad/deploy?create=true", "POST"],
  ] as const,
)(
  "application name middleware rejects %s",
  async ([path, method], { cloud }) => {
    // Arrange
    const generation = "1";

    // Act
    const response = await cloud.request(path, method, generation);

    // Assert
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "INVALID_APPLICATION_NAME",
    });
    expect(cloud.apps.list()).toEqual([]);
  },
);

test("deploy token cannot list applications", async ({ cloud }) => {
  // Arrange
  const { token } =
    await (await cloud.request("/demo/token?create=true", "POST")).json();

  // Act
  const response = await cloud.api.request("/v1/apps", {
    headers: { Authorization: "Bearer " + token },
  });

  // Assert
  expect(response.status).toBe(401);
});

const registrationUrl = "/v1/apps/demo/deploy?create=true";
const deployHeaders = {
  ...releaseHeaders(),
  Cookie: "session=test",
  Origin: controlOrigin,
  "Content-Type": "application/javascript",
};

test.for([
  { size: 0, status: 422, code: "INVALID_BUNDLE" },
  { size: 1_000_001, status: 413, code: "PAYLOAD_TOO_LARGE" },
])(
  "rejects a $size-byte bundle before registration",
  async ({ size, status, code }, { cloud }) => {
    // Arrange
    const body = " ".repeat(size);

    // Act
    const response = await cloud.api.request(registrationUrl, {
      method: "POST",
      headers: deployHeaders,
      body,
    });

    // Assert
    expect(response.status).toBe(status);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code });
    expect(cloud.apps.list()).toEqual([]);
  },
);

test("deploy stops reading an oversized stream before registration", async ({ cloud }) => {
  // Arrange
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(1_000_000));
      controller.enqueue(new Uint8Array(1));
    },
    cancel() {
      cancelled = true;
    },
  });
  const init = {
    method: "POST",
    headers: { ...deployHeaders, "Content-Length": "1" },
    body,
    duplex: "half" as const,
  };

  // Act
  const response = await cloud.api.request(registrationUrl, init);

  // Assert
  expect(response.status).toBe(413);
  expect(cancelled).toBe(true);
  expect(cloud.apps.list()).toEqual([]);
});

test("an interrupted bundle upload cannot register an application", async ({ cloud }) => {
  // Arrange
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array([1]));
    },
    pull(controller) {
      controller.error(new Error("Upload interrupted"));
    },
  });
  const init = {
    method: "POST",
    headers: deployHeaders,
    body,
    duplex: "half" as const,
  };

  // Act
  const response = await cloud.api.request(registrationUrl, init);

  // Assert
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
  expect(cloud.apps.list()).toEqual([]);
});

test("deploy accepts exactly 1,000,000 bytes for registration", async ({ cloud }) => {
  // Arrange
  const body = "export default {}".padEnd(1_000_000);

  // Act
  const response = await cloud.api.request(registrationUrl, {
    method: "POST",
    headers: deployHeaders,
    body,
  });

  // Assert
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({ status: "applied" });
  expect(cloud.apps.list()).toHaveLength(1);
});

test.for([
  {
    header: "X-Compatibility-Date",
    value: "2026-02-30",
    code: "INVALID_COMPATIBILITY_DATE",
  },
  {
    header: "X-Compatibility-Date",
    value: "2099-01-01",
    code: "INVALID_COMPATIBILITY_DATE",
  },
  {
    header: "X-Compatibility-Flags",
    value: "nodejs_compat",
    code: "UNSUPPORTED_COMPATIBILITY_FLAGS",
  },
])(
  "rejects $header=$value before registration",
  async ({ header, value, code }, { cloud }) => {
    // Arrange
    const headers = { ...deployHeaders, [header]: value };

    // Act
    const response = await cloud.api.request(registrationUrl, {
      method: "POST",
      headers,
      body: "export default {}",
    });

    // Assert
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code });
    expect(cloud.apps.list()).toEqual([]);
  },
);

test("rejects a deploy without a compatibility date", async ({ cloud }) => {
  // Arrange
  const headers = new Headers(deployHeaders);
  headers.delete("X-Compatibility-Date");

  // Act
  const response = await cloud.api.request(registrationUrl, {
    method: "POST",
    headers,
    body: "export default {}",
  });

  // Assert
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({
    code: "INVALID_COMPATIBILITY_DATE",
  });
  expect(cloud.apps.list()).toEqual([]);
});

test.for(["Application/JavaScript", "application/javascript ; charset=utf-8"])(
  "deploy accepts Content-Type %s",
  async (contentType, { cloud }) => {
    // Arrange
    const headers = { ...deployHeaders, "Content-Type": contentType };

    // Act
    const response = await cloud.api.request(registrationUrl, {
      method: "POST",
      headers,
      body: "export default {}",
    });

    // Assert
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ application: "demo" });
  },
);

test.for(["/v1/deploy", "/v1/apps/demo/deploy?create=true"])(
  "deploy rejects unsupported content type for %s",
  async (path, { cloud }) => {
    // Arrange
    const { token } =
      await (await cloud.request("/demo/token?create=true", "POST")).json();
    const headers = {
      Cookie: "session=test",
      Origin: controlOrigin,
      Authorization: "Bearer " + token,
      "Content-Type": "text/plain",
    };

    // Act
    const response = await cloud.api.request(path, {
      method: "POST",
      headers,
      body: "export default {}",
    });

    // Assert
    expect(response.status).toBe(415);
    expect(await response.json()).toMatchObject({
      code: "UNSUPPORTED_MEDIA_TYPE",
    });
  },
);

test("token mode selects the issuing application without a session", async ({ cloud }) => {
  // Arrange
  const { token, application } =
    await (await cloud.request("/demo/token?create=true", "POST")).json();

  // Act
  const response = await cloud.api.request("/v1/deploy", {
    method: "POST",
    headers: {
      ...releaseHeaders(),
      Authorization: "Bearer " + token,
      "Content-Type": "application/javascript",
    },
    body: "export default {}",
  });

  // Assert
  expect(response.status).toBe(201);
  expect(await response.json()).toMatchObject({
    application: application.name,
    revision: 1,
    status: "applied",
    url: application.url,
  });
});

test.for(["", "/demo"])(
  "read endpoint %s exposes only application data",
  async (path, { cloud }) => {
    // Arrange
    const { application } =
      await (await cloud.request("/demo/token?create=true", "POST")).json();

    // Act
    const response = await cloud.request(path);

    // Assert
    expect(await response.json()).toEqual(path ? application : [application]);
  },
);

test("first token for an existing app preserves the deployment identity", async ({ cloud }) => {
  // Arrange
  await cloud.request("/demo/deploy?create=true", "POST");
  const application = await (await cloud.request("/demo")).json();

  // Act
  const response = await cloud.request("/demo/token", "POST");

  // Assert
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({
    application: { ...application, tokenGeneration: 1 },
    token: expect.any(String),
  });
});

test.for([undefined, "-1", "1.0", "01", "9007199254740992"])(
  "rotation rejects missing or invalid generation %s",
  async (generation, { cloud }) => {
    // Arrange
    const first = await (await cloud.request("/demo/token?create=true", "POST"))
      .json();

    // Act
    const result = await cloud.request(
      "/demo/token/rotate",
      "POST",
      generation,
    );

    // Assert
    expect(result.status).toBe(400);
    expect(await result.json()).toMatchObject({
      code: "TOKEN_GENERATION_REQUIRED",
    });
    expect(cloud.apps.authenticate(first.token)).toEqual(
      fromApi(first.application),
    );
  },
);

test("rotation cannot issue the first token", async ({ cloud }) => {
  // Arrange
  await cloud.request("/demo/deploy?create=true", "POST");

  // Act
  const response = await cloud.request("/demo/token/rotate", "POST", "0");

  // Assert
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "TOKEN_MISSING" });
});

test("a stale rotation on a second connection preserves the winning token", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "rotation-"));
  const path = join(dir.path, "control.db");
  using a = setup(path);
  using b = setup(path);
  await a.request("/demo/token?create=true", "POST");
  const first = await (await a.request("/demo")).json();
  const second = await (await b.request("/demo")).json();

  // Act
  const winner = await (await a.request(
    "/demo/token/rotate",
    "POST",
    String(first.tokenGeneration),
  )).json();
  const stale = await b.request(
    "/demo/token/rotate",
    "POST",
    String(second.tokenGeneration),
  );

  // Assert
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({
    code: "TOKEN_GENERATION_CONFLICT",
  });
  expect(b.apps.authenticate(winner.token)).toMatchObject({
    tokenGeneration: 2,
    revision: 0,
  });
});

test("a rejected hash update rolls back the token generation", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "rotation-"));
  const path = join(dir.path, "control.db");
  using cloud = setup(path);
  const initial = await (await cloud.request("/demo/token?create=true", "POST"))
    .json();
  const db = openDatabase(path);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  db.$client.exec(
    "CREATE TRIGGER reject_update BEFORE UPDATE ON credentials BEGIN SELECT RAISE(ABORT, 'blocked'); END",
  );

  // Act
  const response = await cloud.request("/demo/token/rotate", "POST", "1");

  // Assert
  expect(response.status).toBe(500);
  expect(
    db.$client.prepare(
      "SELECT count(*) FROM token_operations WHERE operation = 'rotate'",
    ).pluck().get(),
  ).toBe(0);
  expect(cloud.apps.authenticate(initial.token)).toEqual(
    fromApi(initial.application),
  );
});

test("a repeated rotation after restart cannot issue or reveal a second secret", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "replay-"));
  const path = join(dir.path, "control.db");
  const key = randomUUIDv7();
  const first = await (async () => {
    using cloud = setup(path);
    await cloud.request("/demo/token?create=true", "POST");
    return (await cloud.request("/demo/token/rotate", "POST", "1", key)).json();
  })();

  // Act
  using reopened = setup(path);
  const replay = await reopened.request("/demo/token/rotate", "POST", "1", key);

  // Assert
  expect(replay.status).toBe(409);
  const body = await replay.json();
  expect(body.code).toBe("TOKEN_ALREADY_ROTATED");
  expect(body).not.toHaveProperty("token");
  expect(reopened.apps.authenticate(first.token)).toMatchObject({
    tokenGeneration: 2,
  });
});

test.for([["demo", "2"], ["other", "1"]] as const)(
  "a completed key cannot target %s with generation %s",
  async ([name, generation], { cloud }) => {
    // Arrange
    const key = randomUUIDv7();
    await cloud.request("/demo/token?create=true", "POST");
    await cloud.request("/other/token?create=true", "POST");
    await cloud.request("/demo/token/rotate", "POST", "1", key);

    // Act
    const result = await cloud.request(
      "/" + name + "/token/rotate",
      "POST",
      generation,
      key,
    );

    // Assert
    expect(result.status).toBe(409);
    expect(await result.json()).toMatchObject({
      code: "IDEMPOTENCY_KEY_CONFLICT",
    });
  },
);

test.for([null, "malformed", "01890a5d-ac96-4e8b-8bd6-c4f0b98f7b6f"])(
  "rotation rejects invalid idempotency key %s",
  async (key, { cloud }) => {
    // Arrange
    const first = await (await cloud.request("/demo/token?create=true", "POST"))
      .json();

    // Act
    const result = await cloud.request("/demo/token/rotate", "POST", "1", key);

    // Assert
    expect(result.status).toBe(400);
    expect(await result.json()).toMatchObject({
      code: "INVALID_IDEMPOTENCY_KEY",
    });
    expect(cloud.apps.authenticate(first.token)).toEqual(
      fromApi(first.application),
    );
  },
);

test("a replayed creation survives restart without disclosing the original token", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "creation-"));
  const path = join(dir.path, "control.db");
  const key = randomUUIDv7();
  const endpoint = "/demo/token?create=true";
  const first = await (async () => {
    using cloud = setup(path);
    return (await cloud.request(endpoint, "POST", undefined, key)).json();
  })();

  // Act
  using reopened = setup(path);
  const response = await reopened.request(endpoint, "POST", undefined, key);

  // Assert
  expect(response.status).toBe(409);
  const body = await response.json();
  expect(body.code).toBe("TOKEN_ALREADY_CREATED");
  expect(body).not.toHaveProperty("token");
  expect(reopened.apps.authenticate(first.token)).toEqual(
    fromApi(first.application),
  );
  expect(reopened.apps.list()).toEqual([fromApi(first.application)]);
});

test.for(["/demo/token", "/other/token?create=true", "/demo/token/rotate"])(
  "creation key cannot be reused for %s",
  async (path, { cloud }) => {
    // Arrange
    const key = randomUUIDv7();
    const first = await (await cloud.request(
      "/demo/token?create=true",
      "POST",
      undefined,
      key,
    )).json();

    // Act
    const response = await cloud.request(path, "POST", "1", key);

    // Assert
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      code: "IDEMPOTENCY_KEY_CONFLICT",
    });
    expect(cloud.apps.authenticate(first.token)).toEqual(
      fromApi(first.application),
    );
    expect(cloud.apps.list()).toEqual([fromApi(first.application)]);
  },
);

test.for([null, "invalid", "01890a5d-ac96-4e8b-8bd6-c4f0b98f7b6f"])(
  "invalid key %s prevents registration during token creation",
  async (key, { cloud }) => {
    // Arrange
    const path = "/demo/token?create=true";

    // Act
    const response = await cloud.request(path, "POST", undefined, key);

    // Assert
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      code: "INVALID_IDEMPOTENCY_KEY",
    });
    expect(cloud.apps.list()).toEqual([]);
  },
);

test.for(["/demo/token", "/demo/token/rotate"])(
  "unsupported GET %s stays not found without an operation key",
  async (path, { cloud }) => {
    // Arrange
    const key = null;

    // Act
    const response = await cloud.request(path, "GET", undefined, key);

    // Assert
    expect(response.status).toBe(404);
  },
);

test("a failed credential insert leaves the registration and key available for retry", async () => {
  // Arrange
  await using dir = await mkdtempDisposable(join(tmpdir(), "create-retry-"));
  const path = join(dir.path, "control.db");
  using cloud = setup(path);
  const db = openDatabase(path);
  using _cleanup = { [Symbol.dispose]: () => db.$client.close() };
  db.$client.exec(
    "CREATE TRIGGER reject_insert BEFORE INSERT ON credentials BEGIN SELECT RAISE(ABORT, 'blocked'); END",
  );
  const key = randomUUIDv7();
  const create = () =>
    cloud.request("/demo/token?create=true", "POST", undefined, key);

  // Act
  const failed = await create();
  const applications = cloud.apps.list();
  db.$client.exec("DROP TRIGGER reject_insert");
  const retry = await create();

  // Assert
  expect(failed.status).toBe(500);
  expect(applications).toEqual([]);
  expect(retry.status).toBe(201);
  expect(await retry.json()).toMatchObject({
    application: { tokenGeneration: 1 },
  });
});

const exportDefaultHash =
  "9aeb8d59b4d483ca6298e9a450fbf37dfd2b4c63990135ab1d040d76314087ec";

function storedBundles(artifacts: string) {
  const directory = join(artifacts, "sha256");
  return existsSync(directory) ? readdirSync(directory) : [];
}

test("operator deploy stores the bundle under its SHA-256", async ({ cloud }) => {
  // Arrange
  const path = "/demo/deploy?create=true";

  // Act
  await cloud.request(path, "POST");

  // Assert
  expect(storedBundles(cloud.artifacts)).toEqual([exportDefaultHash + ".js"]);
});

test("token deploy stores the bundle under its SHA-256", async ({ cloud }) => {
  // Arrange
  const { token } =
    await (await cloud.request("/demo/token?create=true", "POST")).json();

  // Act
  await cloud.api.request("/v1/deploy", {
    method: "POST",
    headers: { ...deployHeaders, Authorization: "Bearer " + token },
    body: "export default {}",
  });

  // Assert
  expect(storedBundles(cloud.artifacts)).toEqual([exportDefaultHash + ".js"]);
});

test("deploy of a missing application stores nothing", async ({ cloud }) => {
  // Arrange
  const path = "/demo/deploy";

  // Act
  await cloud.request(path, "POST");

  // Assert
  expect(storedBundles(cloud.artifacts)).toEqual([]);
});

test("a token rotated during the upload cannot store a bundle", async ({ cloud }) => {
  // Arrange
  const { token } =
    await (await cloud.request("/demo/token?create=true", "POST")).json();
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      await cloud.request("/demo/token/rotate", "POST", "1");
      controller.enqueue(new TextEncoder().encode("export default {}"));
      controller.close();
    },
  }, { highWaterMark: 0 });
  const init = {
    method: "POST",
    headers: { ...deployHeaders, Authorization: "Bearer " + token },
    body,
    duplex: "half" as const,
  };

  // Act
  const response = await cloud.api.request("/v1/deploy", init);

  // Assert
  expect(response.status).toBe(401);
  expect(storedBundles(cloud.artifacts)).toEqual([]);
});

test.for(
  [
    {
      outcome: { kind: "rejected", reason: "bundle_rejected" },
      status: 422,
      code: "BUNDLE_REJECTED",
    },
    {
      outcome: { kind: "rejected", reason: "health_check_failed" },
      status: 422,
      code: "HEALTH_CHECK_FAILED",
    },
    {
      outcome: { kind: "rejected", reason: "health_check_timeout" },
      status: 422,
      code: "HEALTH_CHECK_TIMEOUT",
    },
    {
      outcome: { kind: "unavailable" },
      status: 503,
      code: "VALIDATION_UNAVAILABLE",
    },
  ] as const,
)(
  "deploy reports $code when validation does not pass",
  async ({ outcome, status, code }) => {
    // Arrange
    using cloud = setup(":memory:", domain("apps.example.com"), outcome);

    // Act
    const response = await cloud.request("/demo/deploy?create=true", "POST");

    // Assert
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  },
);

test("deploy returns why the bundle was rejected", async () => {
  // Arrange
  using cloud = setup(":memory:", domain("apps.example.com"), {
    kind: "rejected",
    reason: "health_check_failed",
    detail: "Error: boom",
  });

  // Act
  const response = await cloud.request("/demo/deploy?create=true", "POST");

  // Assert
  expect(await response.json()).toMatchObject({ detail: "Error: boom" });
});

test("reconcile confirms the saved deployment", async ({ cloud }) => {
  // Arrange
  await cloud.request("/demo/deploy?create=true", "POST");

  // Act
  const response = await cloud.request("/demo/reconcile", "POST");

  // Assert
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    application: "demo",
    revision: 1,
    status: "applied",
  });
});

test.for([
  { path: "/demo/reconcile", status: 409, code: "NOTHING_TO_RECONCILE" },
  { path: "/other/reconcile", status: 404, code: "APPLICATION_NOT_FOUND" },
])(
  "reconcile of $path reports $code",
  async ({ path, status, code }, { cloud }) => {
    // Arrange
    await cloud.request("/demo/token?create=true", "POST");

    // Act
    const response = await cloud.request(path, "POST");

    // Assert
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  },
);

test("a repeated deploy with another bundle under the same key is refused", async ({ cloud }) => {
  // Arrange
  const headers = { ...deployHeaders };
  await cloud.api.request(registrationUrl, {
    method: "POST",
    headers,
    body: "export default {}",
  });

  // Act
  const response = await cloud.api.request(registrationUrl, {
    method: "POST",
    headers,
    body: "export default []",
  });

  // Assert
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({
    code: "IDEMPOTENCY_KEY_CONFLICT",
  });
});

test("deploys of different applications overlap without conflict", async ({ cloud }) => {
  // Arrange
  const paths = ["/demo/deploy?create=true", "/other/deploy?create=true"];

  // Act
  const responses = await Promise.all(
    paths.map((path) => cloud.request(path, "POST")),
  );

  // Assert
  expect(responses.map((response) => response.status)).toEqual([201, 201]);
});

test("a deploy token can read its own release without a session", async ({ cloud }) => {
  // Arrange
  const { token } =
    await (await cloud.request("/demo/token?create=true", "POST")).json();
  const { releaseId } = await (await cloud.request("/demo/deploy", "POST"))
    .json();

  // Act
  const response = await cloud.api.request("/v1/releases/" + releaseId, {
    headers: { Authorization: "Bearer " + token },
  });

  // Assert
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  await contract("control").response(
    "get",
    "/v1/releases/{id}",
    response.clone(),
  );
  expect(await response.json()).toEqual({
    releaseId,
    revision: 1,
    status: "applied",
  });
});

test("a different application's token cannot discover a release", async ({ cloud }) => {
  // Arrange
  const { token } =
    await (await cloud.request("/other/token?create=true", "POST")).json();
  const { releaseId } =
    await (await cloud.request("/demo/deploy?create=true", "POST")).json();

  // Act
  const response = await cloud.api.request("/v1/releases/" + releaseId, {
    headers: { Authorization: "Bearer " + token },
  });

  // Assert
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ code: "RELEASE_NOT_FOUND" });
});

test("operator cookies cannot replace a deploy token for release status", async ({ cloud }) => {
  // Arrange
  const { releaseId } =
    await (await cloud.request("/demo/deploy?create=true", "POST")).json();

  // Act
  const response = await cloud.api.request("/v1/releases/" + releaseId, {
    headers: { Cookie: "session=test" },
  });

  // Assert
  expect(response.status).toBe(401);
});
