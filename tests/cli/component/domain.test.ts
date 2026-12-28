import { loginInput } from "../support/fixtures/login-input.ts";
import { readFileSync } from "node:fs";
import { mkdtempDisposable } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test as base } from "vitest";

const origin = "https://deploy.example.com";
const cookie = "__Secure-better-auth.session_token=test-domain";

const initialInstallation = {
  controlOrigin: origin,
  applicationsDomain: "apps.example.com",
  exampleApplicationUrl: "https://app.apps.example.com",
  dnsStatus: "unverified",
  tlsStatus: "unverified",
  revision: 3,
};

const test = base.extend<{ config: string }>({
  config: async ({ task: _task }, use) => {
    await using config = await mkdtempDisposable(
      join(tmpdir(), "ruli-domain-cli-"),
    );
    await use(config.path);
  },
});

function runDenoCli(config: string, args: string[], script: string) {
  return spawnSync("deno", [
    "run",
    "--no-prompt",
    "--allow-env",
    "--allow-sys=uid",
    "--allow-read",
    "--allow-write=" + config,
    "-",
    ...args,
  ], {
    input: script,
    env: {
      ...process.env,
      HOME: undefined,
      XDG_CONFIG_HOME: config,
      NO_COLOR: "1",
    },
    encoding: "utf8",
  });
}

function prepareProfile(config: string): void {
  const added = runDenoCli(
    config,
    ["host", "add", "pilot", "--url", origin],
    `
    import { main } from "./apps/cli/src/main.ts";
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
  expect(added.status, added.stderr).toBe(0);

  const result = runDenoCli(
    config,
    [],
    `
    import { profile } from "./apps/cli/src/hosts/service/profile.ts";
    import { profileFiles } from "./apps/cli/src/hosts/infra/repo/files.ts";
    const host = profile(profileFiles()).select();
    host.login("${cookie}");
  `,
  );
  expect(result.status, result.stderr).toBe(0);
}

test("domain apps reads revision, sends PATCH with session and Origin and renders result", ({ config }) => {
  // Arrange
  prepareProfile(config);
  const updated = {
    ...initialInstallation,
    applicationsDomain: "example-apps.net",
    exampleApplicationUrl: "https://app.example-apps.net",
    revision: 4,
  };

  // Act
  const result = runDenoCli(
    config,
    ["domain", "apps", "example-apps.net"],
    `
    import { main } from "./apps/cli/src/main.ts";
    const calls = [];
    globalThis.fetch = async (request) => {
      const body = request.method === "PATCH" ? await request.json() : null;
      calls.push({
        url: request.url,
        method: request.method,
        cookie: request.headers.get("cookie"),
        origin: request.headers.get("origin"),
        body,
      });
      if (request.method === "GET") {
        return Response.json(${JSON.stringify(initialInstallation)});
      }
      if (request.method === "PATCH") return Response.json(${
      JSON.stringify(updated)
    });
      return new Response(null, { status: 405 });
    };
    await main({ version: "0.0.0", commit: "test" });
    Deno.writeTextFileSync(${
      JSON.stringify(join(config, "calls.json"))
    }, JSON.stringify(calls));
  `,
  );

  // Assert
  expect(result.status, result.stderr).toBe(0);
  const calls = JSON.parse(readFileSync(join(config, "calls.json"), "utf8"));
  expect(calls).toEqual([
    {
      url: origin + "/v1/installation",
      method: "GET",
      cookie,
      origin,
      body: null,
    },
    {
      url: origin + "/v1/installation",
      method: "PATCH",
      cookie,
      origin,
      body: { applicationsDomain: "example-apps.net", revision: 3 },
    },
  ]);
  expect(result.stdout).toContain("example-apps.net");
  expect(result.stdout).toContain(
    "Existing application addresses are unchanged",
  );
});

test.for([true, false])(
  "auth login prints domain notice only for Control firstLogin %s",
  (firstLogin, { config }) => {
    // Arrange
    prepareProfile(config);

    // Act
    const result = runDenoCli(
      config,
      ["auth", "login"],
      `
      import { main } from "./apps/cli/src/main.ts";
      ${loginInput}
      globalThis.fetch = async () => Response.json(
        {
          status: "authenticated",
          firstLogin: ${String(firstLogin)},
          installation: ${JSON.stringify(initialInstallation)},
        },
        { headers: { "Set-Cookie": "${cookie}; Path=/; HttpOnly" } },
      );
      await main({ version: "0.0.0", commit: "test" });
    `,
    );

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("✓ Signed in");
    if (firstLogin) {
      expect(result.stdout).toContain("Domain setup");
      expect(result.stdout).toContain("apps.example.com");
      expect(result.stdout).toContain("example-apps.net");
      expect(result.stdout).toContain(
        "$ ruli domain origin admin.example.com\n",
      );
      expect(result.stdout).toContain("$ ruli domain apps example-apps.net\n");
    } else {
      expect(result.stdout).not.toContain("Domain setup");
      expect(result.stdout).not.toContain("ruli domain apps");
    }
  },
);

test("domain commands omit --host from help", () => {
  // Arrange
  const paths = [
    ["domain", "--help"],
    ["domain", "origin", "--help"],
    ["domain", "apps", "--help"],
  ];

  // Act & Assert
  for (const args of paths) {
    const result = spawnSync("deno", [
      "run",
      "--no-prompt",
      "apps/cli/src/main.ts",
      ...args,
    ], { encoding: "utf8", env: { ...process.env, NO_COLOR: "1" } });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).not.toContain("--host");
    expect(result.stdout).toContain("--json");
  }
});

test("domain origin without argument shows current origin and with argument updates it", ({ config }) => {
  // Arrange
  prepareProfile(config);
  const updated = {
    ...initialInstallation,
    controlOrigin: "https://new-admin.example.com:8443",
    revision: 4,
  };

  // Act
  const shown = runDenoCli(
    config,
    ["domain", "origin"],
    `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => Response.json(${
      JSON.stringify(initialInstallation)
    });
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
  const changed = runDenoCli(
    config,
    ["domain", "origin", "new-admin.example.com:8443"],
    `
    import { main } from "./apps/cli/src/main.ts";
    const calls = [];
    globalThis.fetch = async (request) => {
      const body = request.method === "PATCH" ? await request.json() : null;
      calls.push({ method: request.method, body });
      if (request.method === "GET") return Response.json(${
      JSON.stringify(initialInstallation)
    });
      return Response.json(${JSON.stringify(updated)});
    };
    await main({ version: "0.0.0", commit: "test" });
    Deno.writeTextFileSync(${
      JSON.stringify(join(config, "origin-calls.json"))
    }, JSON.stringify(calls));
  `,
  );

  // Assert
  expect(shown.status, shown.stderr).toBe(0);
  expect(shown.stdout).toContain("Control origin (admin)");
  expect(shown.stdout).toContain(origin);

  expect(changed.status, changed.stderr).toBe(0);
  const calls = JSON.parse(
    readFileSync(join(config, "origin-calls.json"), "utf8"),
  );
  expect(calls).toEqual([
    { method: "GET", body: null },
    {
      method: "PATCH",
      body: {
        controlOrigin: "new-admin.example.com:8443",
        revision: 3,
      },
    },
  ]);
  expect(changed.stdout).toContain("Admin origin updated");
  expect(changed.stdout).toContain("Existing sessions were revoked");
});

test("setting the current admin origin reports no change and skips login instructions", ({ config }) => {
  // Arrange
  prepareProfile(config);

  // Act
  const result = runDenoCli(
    config,
    ["domain", "origin", "deploy.example.com"],
    `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => Response.json(${
      JSON.stringify(initialInstallation)
    });
    await main({ version: "0.0.0", commit: "test" });
  `,
  );

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("Admin origin unchanged");
  expect(result.stdout).toContain(origin);
  expect(result.stdout).not.toContain("revoked");
  expect(result.stdout).not.toContain("ruli auth login");
});

test("domain commands render missing-host and server failures as formatted cards", () => {
  // Arrange
  const script = `
    import { main } from "./apps/cli/src/main.ts";
    await main({ version: "0.0.0", commit: "test" });
  `;
  const emptyConfig = spawnSync("deno", [
    "run",
    "--no-prompt",
    "--allow-env",
    "--allow-sys=uid",
    "--allow-read",
    "--allow-write",
    "-",
    "domain",
    "origin",
  ], {
    input: script,
    encoding: "utf8",
    env: {
      ...process.env,
      XDG_CONFIG_HOME: join(tmpdir(), "ruli-domain-empty-" + process.pid),
      HOME: undefined,
      NO_COLOR: "1",
    },
  });

  expect(emptyConfig.status).toBe(1);
  expect(emptyConfig.stderr).toContain(
    "✗ Select a host with ruli host use <name>",
  );
  expect(emptyConfig.stderr).not.toContain("\nruli domain origin\n");
});

test("domain apps renders typed server error through failure formatter", ({ config }) => {
  // Arrange
  prepareProfile(config);
  const errorBody = {
    code: "INSTALLATION_DOMAIN_INVALID",
    message: "Applications domain is invalid or overlaps the control hostname.",
    statusCode: "UNPROCESSABLE_ENTITY",
  };

  // Act
  const result = runDenoCli(
    config,
    ["domain", "apps", "admin.example.com"],
    `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async (request) => {
      if (request.method === "GET") {
        return Response.json(${JSON.stringify(initialInstallation)});
      }
      return Response.json(${JSON.stringify(errorBody)}, { status: 422 });
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("✗ " + errorBody.message);
  expect(result.stderr).toContain("INSTALLATION_DOMAIN_INVALID");
  expect(result.stdout).not.toContain("code =");
});

test.for([
  { args: ["domain", "apps"], method: "GET" },
  { args: ["domain", "origin", "admin.example.com"], method: "PATCH" },
])(
  "domain rejects invalid $method data in both output modes",
  ({ args, method }, { config }) => {
    // Arrange
    prepareProfile(config);
    const script = `
    import {main} from "./apps/cli/src/main.ts";
    globalThis.fetch = async request => Response.json(request.method === "${method}"
      ? {revision:0}
      : ${JSON.stringify(initialInstallation)});
    await main({version:"0.0.0",commit:"test"});
  `;

    // Act
    const plain = runDenoCli(config, args, script);
    const json = runDenoCli(config, [...args, "--json"], script);

    // Assert
    expect(plain.status).toBe(1);
    expect(plain.stdout).toBe("");
    expect(plain.stderr).toContain("Invalid installation response");
    expect(json.status).toBe(1);
    expect(json.stdout).toBe("");
    expect(JSON.parse(json.stderr)).toEqual({
      error: "Invalid installation response",
    });
  },
);
