import { unusedArtifacts, unusedGateway } from "../support/artifacts.ts";
import { authConfig } from "../support/auth.ts";
import { execFile } from "node:child_process";
import { randomBytes, randomUUIDv7 } from "node:crypto";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test as base } from "vitest";
import { openDatabase } from "../../../apps/control/src/shared/infra/persistence/database.ts";
import { server } from "../../../apps/control/src/server.ts";
import { operatorAuth } from "../../../apps/control/src/operator/infra/auth/better-auth.ts";

type Database = ReturnType<typeof openDatabase>;
type Api = Awaited<ReturnType<typeof server>>;

const test = base.extend<{
  dbPath: string;
  openDb: (path?: string) => Database;
}>({
  dbPath: async ({ task: _task }, use) => {
    await using directory = await mkdtempDisposable(
      join(tmpdir(), "regulik-installation-"),
    );

    await use(join(directory.path, "control.db"));
  },
  openDb: async ({ dbPath: _dbPath }, use) => {
    const handles: Database[] = [];

    await use((path = ":memory:") => {
      const db = openDatabase(path);
      handles.push(db);
      return db;
    });

    for (const db of handles.reverse()) {
      if (db.$client.open) db.$client.close();
    }
  },
});

const secret = randomBytes(48).toString("hex");
const account = { email: "admin@example.com", password: "test-password-m2" };
let loginIpCounter = 1;

const initialSeed = {
  origin: "admin.example.com:8443",
  domain: "apps.example.com",
};
const initialSeedUrl = "https://admin.example.com:8443";

function countRows(
  db: Database,
  table: "installation" | "session",
): number {
  return db.$client.prepare(`SELECT count(*) FROM "${table}"`).pluck()
    .get() as number;
}

async function login(
  api: Api,
  origin: string,
  extra: {
    host?: string;
    forwardedProto?: string;
    forwardedHost?: string;
    password?: string;
  } = {},
) {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    origin,
    "x-forwarded-for": "192.0.2." + (loginIpCounter++ % 250 + 1),
  };
  if (extra.host) headers.host = extra.host;
  if (extra.forwardedProto) headers["x-forwarded-proto"] = extra.forwardedProto;
  if (extra.forwardedHost) headers["x-forwarded-host"] = extra.forwardedHost;

  const response = await api.request(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers,
    body: JSON.stringify({
      email: account.email,
      password: extra.password ?? account.password,
    }),
  });
  return {
    status: response.status,
    response,
    body: await response.json().catch(() => null),
    cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "",
    setCookie: response.headers.get("set-cookie"),
  };
}

async function startConfigured(openDb: (path?: string) => Database) {
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: initialSeed,
  });
  const session = await login(api, initialSeedUrl);
  expect(session.status).toBe(200);
  return { db, api, session };
}

test("installation table keeps original schema and singleton key", ({ openDb }) => {
  // Arrange
  const db = openDb();

  // Act
  const columns = db.$client.prepare("PRAGMA table_info(installation)")
    .all() as { name: string; notnull: number }[];
  db.$client.prepare(`
    INSERT INTO installation (id, control_origin, applications_domain)
    VALUES (1, 'admin.example.com', 'apps.example.com')
  `).run();
  const duplicate = () =>
    db.$client.prepare(`
      INSERT INTO installation (id, control_origin, applications_domain)
      VALUES (1, 'other.example.com', 'other.example.com')
    `).run();

  // Assert
  expect(columns.map((column) => column.name)).toEqual([
    "id",
    "control_origin",
    "applications_domain",
    "revision",
  ]);
  expect(columns.map((column) => column.notnull)).toEqual([1, 1, 1, 1]);
  expect(duplicate).toThrow();
});

test("fresh database without seed starts and bootstraps operator without fixing settings", async ({ openDb }) => {
  // Arrange
  const db = openDb();

  // Act
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });
  const health = await api.request("https://anything.example.com/health");
  const unknownPage = await api.request("https://anything.example.com/");

  // Assert
  expect(health.status).toBe(200);
  expect(unknownPage.status).toBe(404);
  expect(countRows(db, "installation")).toBe(0);
  expect(db.$client.prepare('SELECT count(*) FROM "user"').pluck().get()).toBe(
    1,
  );
});

test("explicit files pair is saved from files at startup and reused on login", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: {
      origin: "admin.example.com:8443",
      domain: "apps.from-file.example.com",
    },
  });

  // Act
  const storedAtStartup = countRows(db, "installation");
  const failed = await login(api, "https://admin.example.com:8443", {
    password: "wrong-password",
  });
  const success = await login(api, "https://admin.example.com:8443");

  // Assert
  expect(storedAtStartup).toBe(1);
  expect(failed.status).toBe(401);
  expect(success.status).toBe(200);
  expect(success.body).toEqual({
    status: "authenticated",
    firstLogin: false,
    installation: {
      controlOrigin: "https://admin.example.com:8443",
      applicationsDomain: "apps.from-file.example.com",
      exampleApplicationUrl: "https://app.apps.from-file.example.com",
      dnsStatus: "unverified",
      tlsStatus: "unverified",
      revision: 1,
    },
  });
  expect(countRows(db, "installation")).toBe(1);
});

test.for([
  { domain: "trusted-apps.example.net" },
  { origin: "admin.example.com" },
])(
  "partial initial domain files %j reject startup without writing installation",
  async (seed, { openDb }) => {
    // Arrange
    const db = openDb();

    // Act
    const startup = server(db, {
      artifactsDirectory: unusedArtifacts,
      gatewayUrl: unusedGateway,
      routesDirectory: "/dev/null/routes",
      secret,
      bootstrap: () => account,
      initialDomains: seed,
    });

    // Assert
    await expect(startup).rejects.toThrow("control-origin and apps-domain");
    expect(countRows(db, "installation")).toBe(0);
  },
);

test("without control-origin login refuses to guess origin from untrusted headers", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });

  // Act
  const session = await login(api, "https://admin.example.com", {
    host: "admin.example.com",
    forwardedProto: "http",
  });

  // Assert
  expect(session.status).toBe(403);
  expect(session.body.code).toBe("FORBIDDEN");
  expect(session.setCookie).toBeNull();
  expect(countRows(db, "installation")).toBe(0);
  expect(countRows(db, "session")).toBe(0);
});

test("Origin header cannot choose origin and Host spoofing is rejected", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });

  // Act
  const evilOrigin = await login(api, "https://evil.example.com", {
    host: "admin.example.com",
    forwardedProto: "https",
  });
  const httpProto = await login(api, "https://admin.example.com", {
    host: "admin.example.com",
    forwardedProto: "http",
  });

  // Assert
  expect(evilOrigin.status).toBe(403);
  expect(httpProto.status).toBe(403);
  expect(countRows(db, "installation")).toBe(0);
  expect(countRows(db, "session")).toBe(0);
});

test("derived origin ignores X-Forwarded-Host and keeps standard portless host", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });

  // Act
  const session = await login(api, "https://admin.example.com", {
    host: "admin.example.com",
    forwardedProto: "https",
    forwardedHost: "evil.example.com",
  });

  // Assert
  expect(session.status).toBe(200);
  expect(session.body.installation.controlOrigin).toBe(
    "https://admin.example.com",
  );
});

test("IP auto origin without derivable domain rejects after password check and revokes session", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });

  // Act
  const session = await login(api, "https://127.0.0.1:8443", {
    host: "127.0.0.1:8443",
    forwardedProto: "https",
  });

  // Assert
  expect(session.status).toBe(422);
  expect(session.body.code).toBe("APPLICATIONS_DOMAIN_REQUIRED");
  expect(session.setCookie).toBeNull();
  expect(countRows(db, "installation")).toBe(0);
  expect(countRows(db, "session")).toBe(0);
});

test("non-admin password login never fixes installation or returns cookies", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: {
      origin: "admin.example.com",
      domain: "apps.example.com",
    },
  });
  const auth = operatorAuth(db, authConfig("admin.example.com", secret)).auth;
  await auth.api.signUpEmail({
    body: {
      name: "Member",
      email: "member@example.com",
      password: "member-password-1",
    },
  });

  // Act
  const response = await api.request(
    "https://admin.example.com/api/auth/sign-in/email",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        origin: "https://admin.example.com",
      },
      body: JSON.stringify({
        email: "member@example.com",
        password: "member-password-1",
      }),
    },
  );

  // Assert
  expect(response.status).toBe(403);
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(countRows(db, "installation")).toBe(1);
  expect(countRows(db, "session")).toBe(0);
});

test("concurrent first logins from different origins fix settings once and revoke loser session", async ({ openDb }) => {
  // Arrange
  const db = openDb();
  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
  });
  const one = "https://one.example.com";
  const two = "https://two.example.com";

  // Act
  const [first, second] = await Promise.all([
    login(api, one, { host: "one.example.com", forwardedProto: "https" }),
    login(api, two, { host: "two.example.com", forwardedProto: "https" }),
  ]);

  // Assert
  const statuses = [first.status, second.status].sort();
  expect(statuses).toEqual([200, 409]);
  const winner = first.status === 200 ? first : second;
  const loser = first.status === 200 ? second : first;
  expect(loser.body.code).toBe("INSTALLATION_ORIGIN_CONFLICT");
  expect(loser.setCookie).toBeNull();
  expect(countRows(db, "installation")).toBe(1);
  expect(countRows(db, "session")).toBe(1);

  const storedOrigin = db.$client.prepare(
    "SELECT control_origin FROM installation",
  ).pluck().get();
  expect(storedOrigin).toBe(
    new URL(winner.body.installation.controlOrigin).host,
  );
});

test("stored installation allows startup without seed and ignores later seed values", async ({ dbPath, openDb }) => {
  // Arrange
  const first = openDb(dbPath);
  const firstApi = await server(first, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: initialSeed,
  });
  expect((await login(firstApi, initialSeedUrl)).status).toBe(200);

  // Act
  const second = openDb(dbPath);
  const api = await server(second, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => {
      throw new Error("Unexpected bootstrap");
    },
    initialDomains: {
      origin: "other.example.com",
      domain: "other.example.com",
    },
  });
  const storedLogin = await login(api, initialSeedUrl);
  const sameOriginList = await api.request(initialSeedUrl + "/v1/apps", {
    headers: { cookie: storedLogin.cookie, origin: initialSeedUrl },
  });
  const replacedOriginList = await api.request(
    initialSeedUrl + "/v1/apps",
    {
      headers: {
        cookie: storedLogin.cookie,
        origin: "https://other.example.com",
      },
    },
  );
  const replacedOriginLogin = await login(api, "https://other.example.com", {
    host: "other.example.com",
    forwardedProto: "https",
  });

  const row = second.$client.prepare(
    "SELECT control_origin, applications_domain, revision FROM installation",
  ).get();

  // Assert
  expect(storedLogin.status).toBe(200);
  expect(sameOriginList.status).toBe(200);
  expect(replacedOriginList.status).toBe(403);
  expect(replacedOriginLogin.status).toBe(403);
  expect(row).toEqual({
    control_origin: "admin.example.com:8443",
    applications_domain: "apps.example.com",
    revision: 1,
  });
});

test("invalid initial seed is rejected without saving and can be corrected on restart", async ({ dbPath, openDb }) => {
  // Arrange
  const invalid = openDb(dbPath);
  await expect(
    server(invalid, {
      artifactsDirectory: unusedArtifacts,
      gatewayUrl: unusedGateway,
      routesDirectory: "/dev/null/routes",
      secret,
      bootstrap: () => account,
      initialDomains: {
        origin: "apps.example.com",
        domain: "apps.example.com",
      },
    }),
  ).rejects.toThrow("Control hostname overlaps application domain");
  expect(countRows(invalid, "installation")).toBe(0);
  invalid.$client.close();

  // Act
  const reopened = openDb(dbPath);
  const api = await server(reopened, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: initialSeed,
  });
  await login(api, initialSeedUrl);

  // Assert
  expect(
    reopened.$client.prepare(
      "SELECT control_origin FROM installation",
    ).pluck().get(),
  ).toBe(initialSeed.origin);
});

test("concurrent startups with full files import installation once and later seeds do not overwrite", async ({ dbPath, openDb }) => {
  // Arrange
  const start = (origin: string, domain: string) =>
    promisify(execFile)(process.execPath, [
      "--input-type=module",
      "-e",
      `
    import { initializeDatabase } from "./apps/control/src/shared/infra/persistence/database.ts";
    import { server } from "./apps/control/src/server.ts";
    const db = await initializeDatabase(process.argv[1], async db => {
      await server(db, {
        artifactsDirectory: "/dev/null/artifacts",
        gatewayUrl: "http://127.0.0.1:1",
        routesDirectory: "/dev/null/routes",
        secret: process.argv[2],
        bootstrap: () => ({ email: "admin@example.com", password: "test-password-m2" }),
        initialDomains: { origin: process.argv[3], domain: process.argv[4] },
      });
      return db;
    });
    db.$client.close();
  `,
      dbPath,
      secret,
      origin,
      domain,
    ]);

  // Act
  await Promise.all([
    start("one.example.com", "apps.one.example.com"),
    start("two.example.com", "apps.two.example.com"),
  ]);

  // Assert
  const db = openDb(dbPath);
  expect(countRows(db, "installation")).toBe(1);
  expect(db.$client.prepare('SELECT id FROM "user"').all()).toHaveLength(1);
  const importedOrigin = db.$client.prepare(
    "SELECT control_origin FROM installation WHERE id = 1",
  ).pluck().get() as string;

  const api = await server(db, {
    artifactsDirectory: unusedArtifacts,
    gatewayUrl: unusedGateway,
    routesDirectory: "/dev/null/routes",
    secret,
    bootstrap: () => account,
    initialDomains: {
      origin: "final.example.com",
      domain: "apps.final.example.com",
    },
  });
  const chosen = await login(api, "https://" + importedOrigin);
  expect(chosen.status).toBe(200);
  expect(chosen.body.firstLogin).toBe(false);
  expect(chosen.body.installation.controlOrigin).toBe(
    "https://" + importedOrigin,
  );
  expect(countRows(db, "installation")).toBe(1);
});

test.for(["admin.example.com:0", "bad..example.com"])(
  "rejecting control origin %s preserves the installation and session",
  async (controlOrigin, { openDb }) => {
    // Arrange
    const { api, session } = await startConfigured(openDb);
    const url = initialSeedUrl + "/v1/installation";
    const headers = { cookie: session.cookie, origin: initialSeedUrl };

    // Act
    const response = await api.request(url, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ controlOrigin, revision: 1 }),
    });
    const current = await api.request(url, { headers });

    // Assert
    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({ code: "INVALID_REQUEST" });
    expect(current.status).toBe(200);
    expect(await current.json()).toMatchObject({
      controlOrigin: initialSeedUrl,
      applicationsDomain: initialSeed.domain,
      revision: 1,
    });
  },
);

test("installation API exposes addresses and guards domain change with revision and Origin checks", async ({ openDb }) => {
  // Arrange
  const { api, session } = await startConfigured(openDb);
  const authHeaders = { cookie: session.cookie, origin: initialSeedUrl };

  // Act
  const view = await api.request(initialSeedUrl + "/v1/installation", {
    headers: authHeaders,
  });

  const createToken = (name: string) =>
    api.request(initialSeedUrl + `/v1/apps/${name}/token?create=true`, {
      method: "POST",
      headers: { ...authHeaders, "Idempotency-Key": randomUUIDv7() },
    });
  expect((await createToken("shop")).status).toBe(201);

  const wrongOrigin = await api.request(
    initialSeedUrl + "/v1/installation",
    {
      method: "PATCH",
      headers: {
        ...authHeaders,
        origin: "https://evil.example.com",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        applicationsDomain: "separate.example.net",
        revision: 1,
      }),
    },
  );
  const missingOrigin = await api.request(
    initialSeedUrl + "/v1/installation",
    {
      method: "PATCH",
      headers: { cookie: session.cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        applicationsDomain: "separate.example.net",
        revision: 1,
      }),
    },
  );
  const stale = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      applicationsDomain: "separate.example.net",
      revision: 9,
    }),
  });
  const overlap = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      applicationsDomain: "admin.example.com",
      revision: 1,
    }),
  });
  const updated = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: JSON.stringify({
      applicationsDomain: "separate.example.net",
      revision: 1,
    }),
  });
  const updatedBody = await updated.json();

  expect((await createToken("crm")).status).toBe(201);
  const shop = await (await api.request(initialSeedUrl + "/v1/apps/shop", {
    headers: authHeaders,
  })).json();
  const crm = await (await api.request(initialSeedUrl + "/v1/apps/crm", {
    headers: authHeaders,
  })).json();

  // Assert
  expect(view.status).toBe(200);
  expect((await view.json()).exampleApplicationUrl).toBe(
    "https://app.apps.example.com",
  );

  expect(wrongOrigin.status).toBe(403);
  expect(wrongOrigin.headers.get("cache-control")).toBe("no-store");
  expect(missingOrigin.status).toBe(403);
  expect(missingOrigin.headers.get("cache-control")).toBe("no-store");
  expect(stale.status).toBe(409);
  expect((await stale.json()).code).toBe("INSTALLATION_REVISION_CONFLICT");
  expect(overlap.status).toBe(422);
  expect(overlap.headers.get("cache-control")).toBe("no-store");
  expect(updated.status).toBe(200);
  expect(updatedBody).toMatchObject({
    applicationsDomain: "separate.example.net",
    revision: 2,
  });
  expect(shop.domain.hostname).toBe("shop.apps.example.com");
  expect(crm.domain.hostname).toBe("crm.separate.example.net");
});

test("changing control origin via API checks overlap, revokes sessions and allows login on new origin", async ({ openDb }) => {
  // Arrange
  const { db, api, session } = await startConfigured(openDb);
  const headers = {
    cookie: session.cookie,
    origin: initialSeedUrl,
    "Content-Type": "application/json",
  };

  // Act
  const overlap = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      controlOrigin: "shop.apps.example.com",
      revision: 1,
    }),
  });
  const schemeInput = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      controlOrigin: "https://new-admin.example.com:8443",
      revision: 1,
    }),
  });
  const updated = await api.request(initialSeedUrl + "/v1/installation", {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      controlOrigin: "new-admin.example.com:8443",
      revision: 1,
    }),
  });
  const updatedBody = await updated.json();
  const oldCookieRequest = await api.request(
    "https://new-admin.example.com:8443/v1/installation",
    {
      headers: {
        cookie: session.cookie,
        origin: "https://new-admin.example.com:8443",
      },
    },
  );
  const newLogin = await login(api, "https://new-admin.example.com:8443");

  // Assert
  expect(overlap.status).toBe(422);
  expect(overlap.headers.get("cache-control")).toBe("no-store");
  expect(schemeInput.status).toBe(400);
  expect(schemeInput.headers.get("cache-control")).toBe("no-store");
  expect(updated.status).toBe(200);
  expect(updatedBody).toMatchObject({
    controlOrigin: "https://new-admin.example.com:8443",
    applicationsDomain: "apps.example.com",
    revision: 2,
  });
  expect(countRows(db, "session")).toBe(1);
  expect(oldCookieRequest.status).toBe(401);
  expect(newLogin.status).toBe(200);
  expect(newLogin.body.firstLogin).toBe(false);
});
