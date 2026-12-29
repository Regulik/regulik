import { loginInput } from "../support/fixtures/login-input.ts";
import {
  demo,
  issued,
  issuedAt,
  mismatchedDomain,
} from "../support/fixtures/token-issued.ts";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtempDisposable, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test as base } from "vitest";

function runCli(config: string, args: string[], input?: string) {
  return spawnSync("deno", [
    "run",
    "--allow-env",
    "--allow-sys=uid",
    "--allow-read",
    "--allow-write=" + config,
    input ? "-" : "apps/cli/src/main.ts",
    ...args,
  ], {
    input,
    env: { ...process.env, HOME: undefined, XDG_CONFIG_HOME: config },
    encoding: "utf8",
  });
}

function runHost(config: string, ...args: string[]) {
  return runCli(config, ["host", ...args]);
}

const test = base.extend<{ config: string }>({
  config: async ({ task: _task }, use) => {
    await using config = await mkdtempDisposable(
      join(tmpdir(), "ruli-config-"),
    );
    await use(config.path);
  },
});

test("host add uses absolute XDG_CONFIG_HOME without HOME", async ({ config }) => {
  // Arrange
  const url = "https://deploy.example.com";

  // Act
  const result = runHost(config, "add", "pilot", "--url", url);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  const file = await readFile(join(config, "ruli", "hosts.json"), "utf8");
  expect(JSON.parse(file)).toEqual({ hosts: { pilot: url }, active: "pilot" });
});

test("host add preserves a malformed hosts file", async ({ config }) => {
  // Arrange
  const added = runHost(config, "add", "pilot", "--url", origin);
  expect(added.status, added.stderr).toBe(0);

  const path = join(config, "ruli", "hosts.json");
  const malformed = '{"hosts":';
  await writeFile(path, malformed);

  // Act
  const result = runHost(config, "add", "other", "--url", origin);

  // Assert
  expect(result.status).toBe(1);
  expect(await readFile(path, "utf8")).toBe(malformed);
});

test.for(["constructor", "prototype"])(
  "host list preserves the profile named %s across processes",
  (name, { config }) => {
    // Arrange
    const url = "https://deploy.example.com";
    const added = runHost(config, "add", name, "--url", url);
    expect(added.status, added.stderr).toBe(0);

    // Act
    const result = runHost(config, "list", "--json");

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual([{ name, url, active: true }]);
  },
);

const origin = "https://deploy.example.com";
const cookie = "__Secure-better-auth.session_token=test-only";

function useProfile(config: string, action: string) {
  const result = runCli(
    config,
    [],
    `
    import { profile } from "./apps/cli/src/hosts/service/profile.ts";
    import { profileFiles } from "./apps/cli/src/hosts/infra/repo/files.ts";
    const host = profile(profileFiles()).select();
    ${action}
  `,
  );
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

function login(config: string) {
  const added = runHost(config, "add", "pilot", "--url", origin);
  expect(added.status, added.stderr).toBe(0);
  useProfile(config, `host.login("${cookie}");`);
}

function runLogin(config: string, args: string[]) {
  return runCli(
    config,
    ["auth", "login", ...args],
    `
    import { main } from "./apps/cli/src/main.ts";
    ${loginInput}
    globalThis.fetch = async (request) => {
      const body = await request.json();
      if (request.url !== "${origin}/api/auth/sign-in/email" ||
          body.email !== "operator@example.com" || body.password !== "test-password") {
        return new Response(null, { status: 400 });
      }
      return Response.json(
        { status: "authenticated", firstLogin: false, installation: {
          controlOrigin: "${origin}", applicationsDomain: "apps.example.com",
          exampleApplicationUrl: "https://app.apps.example.com", dnsStatus:"unverified",tlsStatus:"unverified",revision:1
        } },
        { headers: { "Set-Cookie": "${cookie}; Path=/; HttpOnly" } },
      );
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
}

test("auth login --json keeps interactive prompts on stderr", ({ config }) => {
  // Arrange
  const added = runHost(config, "add", "pilot", "--url", origin);
  expect(added.status, added.stderr).toBe(0);

  // Act
  const result = runLogin(config, ["--json"]);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout).status).toBe("authenticated");
  expect(result.stderr).toContain("Email for pilot");
  expect(result.stderr).toContain("Password");
  expect(result.stdout + result.stderr).not.toContain("test-password");
});

test("login shows the shared success card and saves the session", async ({ config }) => {
  // Arrange
  const added = runHost(config, "add", "pilot", "--url", origin);
  expect(added.status, added.stderr).toBe(0);

  // Act
  const result = runLogin(config, []);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("✓ Signed in");
  expect(result.stdout).toContain("$ ruli app list");
  expect(result.stdout).not.toContain("test-password");
  expect(
    JSON.parse(await readFile(join(config, "ruli", "pilot.session"), "utf8")),
  ).toEqual({ origin, cookie });
});

test.for(["https://other.example.com", origin + ":8443"])(
  "changing the profile origin to %s blocks cookie use before network access",
  async (url, { config }) => {
    // Arrange
    login(config);
    await writeFile(
      join(config, "ruli", "hosts.json"),
      JSON.stringify({
        active: "pilot",
        hosts: { pilot: url },
      }),
    );

    // Act
    const result = runCli(config, ["app", "list"]);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Run ruli auth login");
    expect(result.stderr).not.toContain(cookie);
  },
);

test("the original origin can reuse a session across processes", ({ config }) => {
  // Arrange
  login(config);

  // Act
  const matches = useProfile(
    config,
    `console.log(host.session() === "${cookie}");`,
  );

  // Assert
  expect(matches).toBe("true");
});

test.for(
  [
    ["an unbound legacy cookie", cookie],
    ["a session without an origin", JSON.stringify({ cookie })],
  ] as const,
)("%s requires a fresh login", async ([, contents], { config }) => {
  // Arrange
  const added = runHost(config, "add", "pilot", "--url", origin);
  expect(added.status, added.stderr).toBe(0);
  await writeFile(join(config, "ruli", "pilot.session"), contents);

  // Act
  const result = runCli(config, ["auth", "logout"]);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Run ruli auth login");
  expect(result.stderr).not.toContain(cookie);
});

function logout(config: string, status: number, body: unknown) {
  return runCli(
    config,
    ["auth", "logout"],
    `
    import { main } from "./apps/cli/src/main.ts";

    globalThis.fetch = async (init) => {
      if (init.url !== "${origin}/api/auth/sign-out" || init.method !== "POST" ||
          new Headers(init.headers).get("Cookie") !== "${cookie}") {
        return new Response(null, { status: 400 });
      }
      const body = ${JSON.stringify(body)};
      const status = ${status};
      return body === null ? new Response(null, { status }) : Response.json(body, { status });
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
}

test.for([
  { failure: "network failure", status: null, body: null },
  { failure: "HTTP 503", status: 503, body: null },
  { failure: "HTTP 202", status: 202, body: { success: true } },
  { failure: "HTTP 204", status: 204, body: null },
  { failure: "negative confirmation", status: 200, body: { success: false } },
  { failure: "missing confirmation", status: 200, body: {} },
  {
    failure: "unexpected fields",
    status: 200,
    body: { success: true, extra: true },
  },
])(
  "logout can retry with the same cookie after $failure",
  async ({ status, body }, { config }) => {
    // Arrange
    login(config);
    const file = join(config, "ruli", "pilot.session");
    const original = await readFile(file, "utf8");

    // Act
    // The subprocess has no network permission, so real fetch fails locally.
    const failed = status === null
      ? runCli(config, ["auth", "logout"])
      : logout(config, status, body);
    const retained = await readFile(file, "utf8");
    const retry = logout(config, 200, { success: true });

    // Assert
    expect(failed.status).toBe(1);
    expect(failed.stderr).toContain(
      status === null ? "Request failed" : "Remote logout failed",
    );
    expect(failed.stderr).not.toContain(cookie);
    expect(retained).toBe(original);
    expect(retry.status, retry.stderr).toBe(0);
    expect(retry.stdout).toContain("✓ Signed out");
    await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
  },
);

test("two CLI writers retain both hosts after reading the same snapshot", async ({ config }) => {
  // Arrange
  const script = `
    import { profile } from "./apps/cli/src/hosts/service/profile.ts";
    import { profileFiles } from "./apps/cli/src/hosts/infra/repo/files.ts";
    const manager = profile(profileFiles());
    console.log("ready");
    await Deno.stdin.read(new Uint8Array(1));
    manager.manage("add", Deno.args[0], "https://" + Deno.args[0] + ".example.com");
  `;
  const writers = ["east", "west"].map((name) =>
    spawn("deno", [
      "eval",
      script,
      name,
    ], { env: { ...process.env, XDG_CONFIG_HOME: config } })
  );
  const done = writers.map((child) => once(child, "close"));
  const ready = writers.map((child, i) =>
    Promise.race([
      once(child.stdout, "data"),
      done[i]?.then(() => {
        throw new Error("Writer stopped before barrier");
      }),
    ])
  );

  // Act
  try {
    await Promise.all(ready);
  } finally {
    for (const child of writers) child.stdin.end("x");
  }

  // Assert
  for (const [code] of await Promise.all(done)) expect(code).toBe(0);
  const list = JSON.parse(runHost(config, "list", "--json").stdout);
  expect(list).toHaveLength(2);
  expect(list).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: "east" }),
    expect.objectContaining({ name: "west" }),
  ]));
});

test.for(["login", "logout"])(
  "delayed %s preserves a newer session",
  (action, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = useProfile(
      config,
      `
    const newer = profile(profileFiles()).select();
    newer.login("new-cookie");
    try {
      host.${action}("old-cookie");
    } catch (error) {
      if (!error.message.includes("changed during login")) throw error;
    }
    console.log(profile(profileFiles()).select().session() === "new-cookie");
  `,
    );

    // Assert
    expect(result).toBe("true");
  },
);

test("a killed CLI writer cannot leave a permanent profile lock", ({ config }) => {
  // Arrange
  login(config);
  const stopped = runCli(
    config,
    [],
    `
    import { profileFiles } from "./apps/cli/src/hosts/infra/repo/files.ts";
    profileFiles().locked(() => Deno.exit(42));
  `,
  );

  // Act
  const added = runHost(
    config,
    "add",
    "west",
    "--url",
    "https://west.example.com",
  );

  // Assert
  expect(stopped.status).toBe(42);
  expect(added.status, added.stderr).toBe(0);
});

test.for(["text", "json"])(
  "rotation prompts for login on an expired session in %s mode without posting",
  (mode, { config }) => {
    // Arrange
    login(config);
    const args = ["app", "token", "rotate", "demo"];
    if (mode === "json") args.push("--json");

    // Act
    const result = runCli(
      config,
      args,
      `
      import { main } from "./apps/cli/src/main.ts";
      globalThis.fetch = async (request) => {
        if (request.method !== "GET") console.log("unexpected write");
        return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
      };
      await main({ version: "0.0.0", commit: "test" });
    `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    const message = mode === "json"
      ? JSON.parse(result.stderr).error
      : result.stderr;
    expect(message).toContain("ruli auth login");
  },
);

test("rotation preserves the uncertainty warning when recovery needs login", ({ config }) => {
  // Arrange
  login(config);

  // Act
  const result = runCli(
    config,
    ["app", "token", "rotate", "demo", "--json"],
    `
    import { main } from "./apps/cli/src/main.ts";
    let attempted = false;
    globalThis.fetch = async (request) => {
      if (request.method === "POST") {
        attempted = true;
        throw new Error("lost response");
      }
      if (attempted) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
      return Response.json({...${JSON.stringify(demo)}, tokenGeneration: 1 });
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  const { error } = JSON.parse(result.stderr);
  expect(error).toContain("Token issuance unconfirmed");
  expect(error).toContain("ruli auth login");
});

function runTokenCommand(
  config: string,
  operation: "rotate" | "create",
  responses: string[],
) {
  return runCli(
    config,
    ["app", "token", operation, "demo", "--json"],
    `
    import { main } from "./apps/cli/src/main.ts";
    const responses = [${responses.join(",")}];
    globalThis.fetch = async (request) => {
      console.log(request.method);
      return responses.shift()();
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
}

const generationResponse = (generation: number) =>
  `() => Response.json({...${
    JSON.stringify(demo)
  }, tokenGeneration: ${generation} })`;
const lostResponse = '() => { throw new Error("lost response"); }';
const unauthorized =
  '() => Response.json({ code: "UNAUTHORIZED" }, { status: 401 })';
const serverError = "() => Response.json({}, { status: 500 })";
const alreadyRotated =
  '() => Response.json({ code: "TOKEN_ALREADY_ROTATED" }, { status: 409 })';

test.for(
  [
    {
      operation: "rotate",
      generation: 1,
      reason: "lost response",
      first: lostResponse,
    },
    { operation: "rotate", generation: 1, reason: "500", first: serverError },
    {
      operation: "create",
      generation: 0,
      reason: "lost response",
      first: lostResponse,
    },
  ] as const,
)(
  "$operation stays unconfirmed after $reason when both retry and status return 401",
  ({ operation, generation, first }, { config }) => {
    // Arrange
    login(config);
    const responses = [
      generationResponse(generation),
      first,
      unauthorized,
      unauthorized,
    ];

    // Act
    const result = runTokenCommand(config, operation, responses);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("GET\nPOST\nPOST\nGET\n");
    const { error } = JSON.parse(result.stderr);
    expect(error).toContain("Token issuance unconfirmed");
    expect(error).toContain("ruli auth login");
    expect(error).toContain("ruli app status demo");
    expect(error).toContain(`Expected generation: ${generation}`);
  },
);

test("rotation stays unconfirmed after POST retry 401 when generation is unchanged", ({ config }) => {
  // Arrange
  login(config);
  const responses = [
    generationResponse(1),
    lostResponse,
    unauthorized,
    generationResponse(1),
  ];

  // Act
  const result = runTokenCommand(config, "rotate", responses);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("GET\nPOST\nPOST\nGET\n");
  const { error } = JSON.parse(result.stderr);
  expect(error).toContain("Token issuance unconfirmed");
  expect(error).toContain("ruli auth login");
  expect(error).toContain("ruli app status demo");
  expect(error).toContain("Expected generation: 1");
});

test.for(
  [
    { operation: "rotate", generation: 1, current: 2 },
    { operation: "create", generation: 0, current: 1 },
  ] as const,
)(
  "$operation reports a lost secret after POST retry 401 when generation changed",
  ({ operation, generation, current }, { config }) => {
    // Arrange
    login(config);
    const responses = [
      generationResponse(generation),
      lostResponse,
      unauthorized,
      generationResponse(current),
    ];

    // Act
    const result = runTokenCommand(config, operation, responses);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("GET\nPOST\nPOST\nGET\n");
    const { error } = JSON.parse(result.stderr);
    expect(error).toContain(
      `generation changed from ${generation} to ${current}`,
    );
    expect(error).toContain("secret cannot be recovered");
  },
);

test("rotation reports a first POST 401 without attempting recovery", ({ config }) => {
  // Arrange
  login(config);
  const responses = [generationResponse(1), unauthorized];

  // Act
  const result = runTokenCommand(config, "rotate", responses);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("GET\nPOST\n");
  const { error } = JSON.parse(result.stderr);
  expect(error).toContain("Unauthorized");
  expect(error).not.toContain("unconfirmed");
});

test("rotation reuses its key and version after a lost response", ({ config }) => {
  // Arrange
  login(config);

  // Act
  const result = runCli(
    config,
    ["app", "token", "rotate", "demo", "--json"],
    `
    import { main } from "./apps/cli/src/main.ts";
    let posts = 0;
    globalThis.fetch = async (init) => {
      if (init.method !== "POST") return Response.json({...${
      JSON.stringify(demo)
    }, tokenGeneration: posts + 1});
      const headers = new Headers(init.headers);
      console.log(headers.get("Idempotency-Key"), headers.get("X-Token-Generation"));
      if (++posts === 1) throw new Error("lost response");
      return Response.json(${JSON.stringify(issuedAt(2))});
    };
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status, result.stderr).toBe(0);
  const lines = result.stdout.trim().split("\n");
  expect(lines).toHaveLength(3);
  expect(lines[0]).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12} 1$/,
  );
  expect(lines[1]).toBe(lines[0]);
  expect(lines[2]).toBe(JSON.stringify(issuedAt(2)));
});

test.for([
  { reason: "short token", data: { application: demo, token: "truncated" } },
  {
    reason: "invalid alphabet",
    data: { application: demo, token: "!".repeat(86) },
  },
  { reason: "missing application", data: { token: issued.token } },
  { reason: "invalid application", data: { ...issued, application: {} } },
  { reason: "mismatched domain", data: mismatchedDomain },
  {
    reason: "another application",
    data: issuedAt(3, "other"),
  },
  { reason: "skipped generation", data: issuedAt(4) },
].flatMap((scenario) => [
  { ...scenario, mode: "text", args: [] },
  { ...scenario, mode: "JSON", args: ["--json"] },
]))(
  "rotation rejects a successful response with $reason in $mode output",
  ({ data, args, mode }, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = runCli(
      config,
      ["app", "token", "rotate", "demo", ...args],
      `
    import { main } from "./apps/cli/src/main.ts";
    let generation = 2;
    globalThis.fetch = async (request) => {
      if (request.method === "GET") return Response.json({...${
        JSON.stringify(demo)
      }, tokenGeneration: generation});
      generation = 3;
      return Response.json(${JSON.stringify(data)});
    };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).not.toContain(data.token);
    const message = mode === "JSON"
      ? JSON.parse(result.stderr).error
      : result.stderr;
    expect(message).toContain("secret cannot be recovered");
  },
);

test.for([
  { attempt: 1, replies: [alreadyRotated], methods: ["GET", "POST"] },
  {
    attempt: 2,
    replies: [lostResponse, alreadyRotated],
    methods: ["GET", "POST", "POST"],
  },
])(
  "rotation accepts a confirmed replay on POST $attempt without recovery",
  ({ replies, methods }, { config }) => {
    // Arrange
    login(config);
    const responses = [generationResponse(1), ...replies];

    // Act
    const result = runTokenCommand(config, "rotate", responses);

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toBe("");
    const lines = result.stdout.trim().split("\n");
    const body = lines.pop();
    expect(lines).toEqual(methods);
    expect(JSON.parse(body ?? "")).toEqual({ code: "TOKEN_ALREADY_ROTATED" });
  },
);

test.for([
  ["{}", "Update the server"],
  [JSON.stringify({ ...demo, tokenGeneration: 0 }), "Create the first token"],
  ['{"tokenGeneration":1}', "Invalid application status"],
])(
  "rotation stops before POST for incompatible status %s",
  ([status, message], { config }) => {
    // Arrange
    login(config);

    // Act
    const result = runCli(
      config,
      ["app", "token", "rotate", "demo"],
      `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async (init) => {
      if (init.method === "POST") console.log("unexpected POST");
      return Response.json(${status});
    };
    await main({ version: "0.0.0", commit: "test" });
  `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(message);
    expect(result.stdout).toBe("");
  },
);

test("failed session replacement leaves the original cookie usable", async ({ config }) => {
  // Arrange
  login(config);
  const file = join(config, "ruli", "pilot.session");
  const original = await readFile(file, "utf8");

  // Act
  const result = runCli(
    config,
    [],
    `
    import { profile } from "./apps/cli/src/hosts/service/profile.ts";
    import { profileFiles } from "./apps/cli/src/hosts/infra/repo/files.ts";
    const host = profile(profileFiles()).select();
    await Deno.permissions.revoke({ name: "write" });
    host.login("replacement");
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(await readFile(file, "utf8")).toBe(original);
});

test.for(["network", "503", "truncated"])(
  "token creation retries %s with the same key and target",
  (failure, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = runCli(
      config,
      ["app", "token", "create", "demo", "--create", "--json"],
      `
    import { main } from "./apps/cli/src/main.ts";
    let posts = 0;
    globalThis.fetch = async (init) => {
      console.error(init.method, init.url, new Headers(init.headers).get("Idempotency-Key"));
      if (++posts === 1) {
        if ("${failure}" === "network") throw new Error("network");
        if ("${failure}" === "503") return new Response(null, {status:503});
        return new Response('{"token":');
      }
      return Response.json(${JSON.stringify(issuedAt(1))}, {status:201});
    };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status, result.stderr).toBe(0);
    const calls = result.stderr.trim().split("\n");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain(
      "POST " + origin + "/v1/apps/demo/token?create=true ",
    );
    expect(calls[0]).toMatch(
      / [0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(calls[1]).toBe(calls[0]);
    expect(JSON.parse(result.stdout)).toEqual(issuedAt(1));
  },
);

test.for(["network", "503"])(
  "logout recovers from %s with the original cookie",
  async (failure, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = runCli(
      config,
      ["auth", "logout", "--json"],
      `
    import { main } from "./apps/cli/src/main.ts";
    let posts = 0;
    globalThis.fetch = async (init) => {
      const headers = new Headers(init.headers);
      if (headers.get("Cookie") !== "${cookie}" || headers.has("Idempotency-Key")) {
        return new Response(null, {status:400});
      }
      if (++posts === 1) {
        if ("${failure}" === "network") throw new Error("network");
        return new Response(null, {status:503});
      }
      return Response.json({ success: true });
    };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ status: "signed out" });
    await expect(readFile(join(config, "ruli", "pilot.session"))).rejects
      .toMatchObject({ code: "ENOENT" });
  },
);

test.for([400, 401, 409, 429, 503])(
  "logout stops at HTTP %i with Retry-After and preserves the cookie",
  async (status, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = runCli(
      config,
      ["auth", "logout", "--json"],
      `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => {
      console.log("request");
      return new Response(null,{status:${status},headers:{"Retry-After":"60"}});
    };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout.trim()).toBe("request");
    expect(
      JSON.parse(await readFile(join(config, "ruli", "pilot.session"), "utf8"))
        .cookie,
    ).toBe(cookie);
  },
);

test.for(["operator", "token"])(
  "typed %s deploy preserves bundle bytes and authentication",
  async (mode, { config }) => {
    // Arrange
    login(config);
    const file = join(config, "worker.js");
    await writeFile(
      file,
      new Uint8Array([239, 187, 191, 47, 47, 32, 240, 159, 140, 141, 10]),
    );
    const args = mode === "operator"
      ? ["deploy", "demo", file, "--create", "--json"]
      : ["deploy", file, "--json"];

    // Act
    const result = runCli(
      config,
      args,
      `
    import { main } from "./apps/cli/src/main.ts";
    Deno.env.delete("TINY_CLOUD_DEPLOY_TOKEN");
    if ("${mode}" === "token") {
      Deno.env.set("TINY_CLOUD_URL","${origin}");
      Deno.env.set("TINY_CLOUD_DEPLOY_TOKEN","test-only");
    }
    globalThis.fetch = async (request) => {
      const headers = request.headers;
      const valid = "${mode}" === "token"
        ? headers.get("authorization") === "Bearer test-only" && !headers.has("cookie")
        : headers.get("cookie") === "${cookie}" && !headers.has("authorization");
      console.error(JSON.stringify({url:request.url,valid,method:request.method,
        type:headers.get("content-type"),bytes:[...new Uint8Array(await request.arrayBuffer())],
        redirect:request.redirect,
        date:headers.get("x-compatibility-date")}));
      return Response.json({application:"demo",releaseId:"rel-12",revision:1,
        status:"pending",url:"https://demo.apps.example.com"},{status:202});
    };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      url: origin +
        (mode === "operator"
          ? "/v1/apps/demo/deploy?create=true"
          : "/v1/deploy"),
      method: "POST",
      valid: true,
      type: "application/javascript",
      bytes: [...await readFile(file)],
      redirect: "error",
      date: "2026-12-16",
    });
    expect(JSON.parse(result.stdout).status).toBe("pending");
  },
);

function inspectApps(config: string, args: string[], data: unknown) {
  return runCli(
    config,
    ["app", ...args],
    `
    import { main } from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => Response.json(${JSON.stringify(data)});
    await main({ version: "0.0.0", commit: "test" });
  `,
  );
}

test.for([
  {
    args: ["list"],
    data: [demo, { ...demo, url: "https://other.example.com" }],
    message: "Invalid application list",
  },
  {
    args: ["status", "demo"],
    data: { ...demo, url: demo.url + "\x1b[2J" },
    message: "Invalid application status",
  },
])(
  "app $args rejects unsafe links in both output modes",
  ({ args, data, message }, { config }) => {
    // Arrange
    login(config);

    // Act
    const plain = inspectApps(config, args, data);
    const json = inspectApps(config, [...args, "--json"], data);

    // Assert
    expect(plain.status).toBe(1);
    expect(plain.stdout).toBe("");
    expect(plain.stderr).toContain(message);
    expect(json.status).toBe(1);
    expect(json.stdout).toBe("");
    expect(JSON.parse(json.stderr)).toEqual({ error: message });
  },
);

test("piped app status prints a plain deployment card", ({ config }) => {
  // Arrange
  login(config);

  // Act
  const result = inspectApps(config, ["status", "demo"], demo);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).not.toContain("\x1b");
  expect(result.stdout).toContain(
    "  Deployment\n    Revision       12\n    Release        release-12",
  );
  expect(result.stdout).toContain("Created        18 Dec 2026, 14:32 UTC");
});

test.for([
  { args: ["list"], data: [demo] },
  { args: ["status", "demo"], data: demo },
])(
  "app $args preserves the API response in JSON mode",
  ({ args, data }, { config }) => {
    // Arrange
    login(config);

    // Act
    const result = inspectApps(config, [...args, "--json"], data);

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe(JSON.stringify(data) + "\n");
  },
);

test.for(["create", "rotate"])(
  "app token %s prints the issued secret only once",
  (operation, { config }) => {
    // Arrange
    login(config);
    const { token } = issued;
    const args = ["app", "token", operation, "demo"];
    if (operation === "create") args.push("--create");

    // Act
    const result = runCli(
      config,
      args,
      `
    import {main} from "./apps/cli/src/main.ts";
    globalThis.fetch = async (request) => request.method === "GET"
      ? Response.json({...${JSON.stringify(demo)}, tokenGeneration:2})
      : Response.json(${
        JSON.stringify(operation === "create" ? issuedAt(1) : issued)
      });
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("✓ Deploy token " + operation + "d");
    expect(result.stdout).toContain(demo.url);
    expect(result.stdout.split(token)).toHaveLength(2);
    expect(result.stdout).not.toContain(" = ");
    expect(result.stdout).not.toContain("\x1b");
    expect(result.stderr).toBe("");
  },
);

test("token conflict suggests rotation without printing response extras", ({ config }) => {
  // Arrange
  login(config);
  const args = ["app", "token", "create", "demo", "--create"];

  // Act
  const result = runCli(
    config,
    args,
    `
    import {main} from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => Response.json({code:"TOKEN_EXISTS", token:"private"}, {status:409});
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("✗ A deploy token already exists.");
  expect(result.stderr).toContain("$ ruli app token rotate demo");
  expect(result.stderr).not.toContain("private");
});

test("JSON token conflict excludes untrusted response fields", ({ config }) => {
  // Arrange
  login(config);
  const args = ["app", "token", "create", "demo", "--create", "--json"];

  // Act
  const result = runCli(
    config,
    args,
    `
    import {main} from "./apps/cli/src/main.ts";
    globalThis.fetch = async () => Response.json({code:"TOKEN_EXISTS", token:"private"}, {status:409});
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(JSON.parse(result.stdout)).toEqual({ code: "TOKEN_EXISTS" });
  expect(result.stderr).toBe("");
});

test("empty host list gives a complete add command", ({ config }) => {
  // Arrange
  const args = ["list"];

  // Act
  const result = runHost(config, ...args);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("No hosts yet.");
  expect(result.stdout).toContain(
    "$ ruli host add pilot --url https://deploy.example.com",
  );
});

test("the first host is displayed as active after adding it", ({ config }) => {
  // Arrange
  const name = "pilot";

  // Act
  const result = runHost(config, "add", name, "--url", origin);

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toMatch(/● pilot +Active/);
  expect(result.stdout).toContain("✓ Host added");
  expect(result.stdout).not.toContain("ruli host use");
});

test("adding another host suggests the command to activate it", ({ config }) => {
  // Arrange
  runHost(config, "add", "pilot", "--url", origin);

  // Act
  const result = runHost(config, "add", "west", "--url", "https://west.test");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toMatch(/○ west +Saved/);
  expect(result.stdout).toContain("$ ruli host use west");
});

test("host list reflects the new selection in plain text", ({ config }) => {
  // Arrange
  runHost(config, "add", "pilot", "--url", origin);
  runHost(config, "add", "west", "--url", "https://west.test");
  runHost(config, "use", "west");

  // Act
  const result = runHost(config, "list");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("NAME   STATUS    URL");
  expect(result.stdout).toContain("pilot  ○ Saved   " + origin);
  expect(result.stdout).toContain("west   ● Active  https://west.test");
  expect(result.stdout).not.toContain("\x1b");
});

test("selecting an active host confirms it is already active", ({ config }) => {
  // Arrange
  runHost(config, "add", "pilot", "--url", origin);

  // Act
  const result = runHost(config, "use", "pilot");

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("✓ Host already active");
  expect(result.stdout).toContain(origin);
});

test("unknown host suggests listing profiles on stderr", ({ config }) => {
  // Arrange
  const name = "missing";

  // Act
  const result = runHost(config, "use", name);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("✗ Unknown host");
  expect(result.stderr).toContain("$ ruli host list");
});

test.for(["add", "use"])(
  "host %s keeps the original JSON fields",
  (action, { config }) => {
    // Arrange
    if (action === "use") runHost(config, "add", "pilot", "--url", origin);
    const options = action === "add" ? ["--url", origin] : [];

    // Act
    const result = runHost(config, action, "pilot", ...options, "--json");

    // Assert
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ name: "pilot", url: origin });
  },
);

test("a duplicate host keeps the original JSON error", ({ config }) => {
  // Arrange
  runHost(config, "add", "pilot", "--url", origin);

  // Act
  const result = runHost(
    config,
    "add",
    "pilot",
    "--url",
    "https://other.test",
    "--json",
  );

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({ error: "Host already exists" });
});

test("a pending deployment is shown without claiming success", async ({ config }) => {
  // Arrange
  login(config);
  const file = join(config, "worker.js");
  await writeFile(file, "export default {};");

  // Act
  const result = runCli(
    config,
    ["deploy", "demo", file, "--create"],
    `
    import { main } from "./apps/cli/src/main.ts";
    Deno.env.delete("TINY_CLOUD_DEPLOY_TOKEN");
    globalThis.fetch = async () => Response.json({
      application:"demo", releaseId:"rel-12", revision:1, status:"pending",
      url:"https://demo.apps.example.com"
    },{status:202});
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toContain("awaiting confirmation");
  expect(result.stdout).toContain("rel-12");
  expect(result.stdout).not.toContain("✓");
});

test("an applied deployment succeeds", async ({ config }) => {
  // Arrange
  login(config);
  const file = join(config, "worker.js");
  await writeFile(file, "export default {};");

  // Act
  const result = runCli(
    config,
    ["deploy", "demo", file, "--create"],
    `
    import { main } from "./apps/cli/src/main.ts";
    Deno.env.delete("TINY_CLOUD_DEPLOY_TOKEN");
    globalThis.fetch = async () => Response.json({
      application:"demo", releaseId:"rel-12", revision:1, status:"applied",
      url:"https://demo.apps.example.com"
    },{status:201});
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toContain("✓ Applied");
});

test("deploy identifies the profile that needs a session", async ({ config }) => {
  // Arrange
  runHost(config, "add", "pilot", "--url", origin);
  const file = join(config, "worker.js");
  await writeFile(file, "export default {};");

  // Act
  const result = runCli(
    config,
    ["deploy", "demo", file],
    `
    import {main} from "./apps/cli/src/main.ts";
    Deno.env.delete("TINY_CLOUD_DEPLOY_TOKEN");
    await main({version:"0.0.0",commit:"test"});
  `,
  );

  // Assert
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("✗ Run ruli auth login");
  expect(result.stdout).toBe("");
});

test.for([
  {
    reason: "rejected credentials",
    response: 'return Response.json({code:"UNAUTHORIZED"},{status:401});',
    message: "✗ Check TINY_CLOUD_DEPLOY_TOKEN and TINY_CLOUD_URL.",
  },
  {
    reason: "transport failure",
    response: 'throw new Error(request.headers.get("Authorization"));',
    message: "✗ Request failed",
  },
])(
  "token deploy keeps credentials private after $reason",
  async ({ response, message }, { config }) => {
    // Arrange
    const file = join(config, "worker.js");
    await writeFile(file, "export default {};");
    const secret = "private-test-token";

    // Act
    const result = runCli(
      config,
      ["deploy", file],
      `
    import {main} from "./apps/cli/src/main.ts";
    Deno.env.set("TINY_CLOUD_DEPLOY_TOKEN","${secret}");
    Deno.env.set("TINY_CLOUD_URL","${origin}");
    globalThis.fetch=async(request)=>{ ${response} };
    await main({version:"0.0.0",commit:"test"});
  `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(message);
    expect(result.stderr).not.toContain(secret);
    expect(result.stderr).not.toContain("auth login");
  },
);

test("a command failure is styled as an error", ({ config }) => {
  // Arrange
  const args = ["app", "list"];

  // Act
  const result = runCli(config, args);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr.trim()).toBe(
    "✗ Select a host with ruli host use <name>",
  );
});

test("an HTTP failure without a formatter hides raw fields", ({ config }) => {
  // Arrange
  const script = `
    import {createOutput} from "./apps/cli/src/commands/infra/cli/output.ts";
    createOutput(false).reportResponse({
      ok:false, response: new Response(null, {status: 500}),
      error: {code: "INTERNAL"},
    });
  `;

  // Act
  const result = runCli(config, [], script);

  // Assert
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr.trim()).toBe("✗ Request failed (HTTP 500).");
});

const maintenance =
  'new Response("<html>Maintenance</html>", {headers: {"Content-Type": "text/html"}})';

test.for([
  { mode: "token", json: false, status: 200, response: maintenance },
  { mode: "token", json: true, status: 200, response: maintenance },
  {
    mode: "operator",
    json: true,
    status: 202,
    response: 'Response.json({releaseId:"rel-12"}, {status:202})',
  },
  {
    mode: "operator",
    json: false,
    status: 204,
    response: "new Response(null, {status:204})",
  },
])(
  "$mode deploy rejects unexpected HTTP $status with json=$json",
  async ({ mode, json, status, response }, { config }) => {
    // Arrange
    if (mode === "operator") login(config);
    const file = join(config, "worker.js");
    await writeFile(file, "export default {};");
    const args = mode === "operator"
      ? ["deploy", "demo", file, "--create"]
      : ["deploy", file];
    if (json) args.push("--json");

    // Act
    const result = runCli(
      config,
      args,
      `
      import { main } from "./apps/cli/src/main.ts";
      Deno.env.delete("TINY_CLOUD_DEPLOY_TOKEN");
      if ("${mode}" === "token") {
        Deno.env.set("TINY_CLOUD_URL", "${origin}");
        Deno.env.set("TINY_CLOUD_DEPLOY_TOKEN", "test-only");
      }
      globalThis.fetch = async () => ${response};
      await main({version:"0.0.0",commit:"test"});
    `,
    );

    // Assert
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    const message = `Unexpected deployment response (HTTP ${status}).`;
    if (json) expect(JSON.parse(result.stderr)).toEqual({ error: message });
    else expect(result.stderr.trim()).toBe("✗ " + message);
  },
);
