import { expect, test } from "vitest";
import * as v from "valibot";
import {
  type FirewallPlan,
  inspectUfw,
} from "../../../apps/cli/src/server/domain/firewall.ts";
import { supportsRelease } from "../../../apps/cli/src/server/domain/platform.ts";
import {
  type Answers,
  configuration,
  type Field,
  input,
  validate,
} from "../../../apps/cli/src/server/domain/configuration.ts";
import {
  type Host,
  install,
  type Questions,
} from "../../../apps/cli/src/server/service/install.ts";
import {
  caddyfile,
  caddyService,
  units,
} from "../../../apps/cli/src/server/infra/units.ts";

const config = v.parse(configuration, {
  deployHostname: "deploy.example.com",
  applicationsDomain: "apps.example.com",
  adminEmail: "operator@example.com",
});
const adminPassword = "private-password";
class Target implements Host {
  readonly #state: { answers: Answers; initialized: boolean };
  readonly calls: Parameters<Host["apply"]>[] = [];
  constructor(answers: Answers, initialized = false) {
    this.#state = { answers, initialized };
  }
  network: FirewallPlan = { missing: [] };
  busy?: { error: string };
  checkPorts() {
    return this.busy;
  }
  firewall() {
    return this.network;
  }
  inspect() {
    return this.#state;
  }
  apply(...args: Parameters<Host["apply"]>) {
    this.calls.push(args);
    return Promise.resolve();
  }
}

class Terminal implements Questions {
  readonly fields: Field[] = [];
  ask(field: Field): Promise<string> {
    this.fields.push(field);
    return Promise.resolve({ ...config, adminPassword }[field]);
  }
}

test("a partial installation only prompts for missing settings", async () => {
  // Arrange
  const target = new Target({
    deployHostname: config.deployHostname,
    adminEmail: config.adminEmail,
  });
  const terminal = new Terminal();

  // Act
  const result = await install(target, terminal);

  // Assert
  expect(terminal.fields).toEqual(["applicationsDomain", "adminPassword"]);
  expect(target.calls).toEqual([[config, adminPassword, []]]);
  expect(result).toEqual({ url: "https://deploy.example.com" });
});

test("unattended installation reports every missing field before touching the VM", async () => {
  // Arrange
  const target = new Target({ adminPassword });

  // Act
  const result = await install(target, undefined);

  // Assert
  expect(result).toEqual({
    error:
      "Missing installation fields: deployHostname, applicationsDomain, adminEmail",
  });
  expect(target.calls).toHaveLength(0);
});

test("a complete configuration never opens a prompt", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  const terminal = new Terminal();

  // Act
  await install(target, terminal);

  // Assert
  expect(terminal.fields).toEqual([]);
  expect(target.calls).toEqual([[config, adminPassword, []]]);
});

test("an initialized installation never replays a supplied password", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword }, true);

  // Act
  await install(target, undefined);

  // Assert
  expect(target.calls).toEqual([[config, undefined, []]]);
});

test("reinstalling without a bootstrap password reuses saved configuration", async () => {
  // Arrange
  const target = new Target(config, true);

  // Act
  await install(target, undefined);

  // Assert
  expect(target.calls).toEqual([[config, undefined, []]]);
});

test("an invalid secret is never included in a failure", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword: "short" });

  // Act
  const result = await install(target, undefined);

  // Assert
  expect(result).toHaveProperty("error");
  expect(JSON.stringify(result)).not.toContain("short");
  expect(target.calls).toHaveLength(0);
});

test("plain text passwords in JSON are rejected", () => {
  // Arrange
  const settings = { ...config, adminPassword };

  // Act
  const valid = v.is(input, settings);

  // Assert
  expect(valid).toBe(false);
});

test("the control hostname cannot be inside the application zone", () => {
  // Arrange
  const settings = { ...config, deployHostname: "control.apps.example.com" };

  // Act
  const result = validate(settings, true);

  // Assert
  expect(result).toHaveProperty("error");
});

test("the application domain leaves space for a route filename", () => {
  // Arrange
  const domain = Array(4).fill("a".repeat(61)).join(".");

  // Act
  const result = validate({ ...config, applicationsDomain: domain }, true);

  // Assert
  expect(result).toHaveProperty("error");
});

test("only Control receives credentials and writable route storage", () => {
  // Arrange
  const image = "localhost/regulik:test";

  // Act
  const services = units("998", image);

  // Assert
  expect(services["regulik-control"]).toContain("/run/credentials/regulik:ro");
  expect(services["regulik-runtime"]).toContain("/var/lib/regulik/routes:ro");
  expect(Object.keys(services)).toEqual(["regulik-control", "regulik-runtime"]);
  expect(services["regulik-runtime"]).not.toContain("credentials");
});

test.each(["regulik-control", "regulik-runtime"] as const)(
  "%s runs under the rootless user manager with the host UID",
  (name) => {
    // Arrange
    const image = "localhost/regulik:test";

    // Act
    const unit = units("998", image)[name];

    // Assert
    expect(unit).toContain("UserNS=keep-id");
    expect(unit).toContain("User=998");
    expect(unit).toContain("DropCapability=all");
    expect(unit).toContain("WantedBy=default.target");
    expect(unit).toContain("TimeoutStartSec=600");
  },
);

test("native Caddy runs as a dedicated user with only the bind capability", () => {
  // Arrange
  const service = caddyService;

  // Act
  const directives = service.split("\n");

  // Assert
  expect(directives).toContain("User=caddy");
  expect(directives).toContain("Group=caddy");
  expect(directives).toContain("AmbientCapabilities=CAP_NET_BIND_SERVICE");
  expect(directives).toContain("CapabilityBoundingSet=CAP_NET_BIND_SERVICE");
  expect(directives).toContain("ProtectSystem=strict");
  expect(directives).toContain("ReadOnlyPaths=/var/lib/regulik/routes");
  expect(directives).toContain("WantedBy=multi-user.target");
  expect(service).toContain(
    "InaccessiblePaths=/etc/regulik/credentials /var/lib/regulik/control /var/lib/regulik/artifacts",
  );
});

test("the platform can obtain its certificate before any routes exist", () => {
  // Arrange
  const installation = config;

  // Act
  const file = caddyfile(installation);

  // Assert
  expect(file).toContain("query domain=deploy.example.com");
  expect(file).toContain("respond @platform 200");
});

test("Caddy checks a local route before allowing certificate issuance", () => {
  // Arrange
  const installation = config;

  // Act
  const file = caddyfile(installation);

  // Assert
  expect(file).toContain("ask http://127.0.0.1:9080/allow");
  expect(file).toContain("bind 127.0.0.1");
  expect(file).toContain("root * /var/lib/regulik/routes");
  expect(file).toContain("file /{query.domain}.json");
  expect(file).not.toContain("8081");
});

test.each([
  ["ubuntu", "24.04"],
  ["ubuntu", "26.04"],
  ["debian", "13"],
])("accepts a supported server release %s %s", (id, version) => {
  // Arrange
  const release = `ID=${id}\nVERSION_ID="${version}"\n`;

  // Act
  const supported = supportsRelease(release);

  // Assert
  expect(supported).toBe(true);
});

test("does not accept a derivative based on Ubuntu 26.04", () => {
  // Arrange
  const release = 'ID=other\nID_LIKE=ubuntu\nVERSION_ID="26.04"';

  // Act
  const supported = supportsRelease(release);

  // Assert
  expect(supported).toBe(false);
});

test("skipping UFW still checks for busy ports", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  target.busy = { error: "TCP port 443 is already in use" };

  // Act
  const result = await install(target, undefined, true);

  // Assert
  expect(result).toEqual(target.busy);
  expect(target.calls).toHaveLength(0);
});

test("skipping UFW bypasses firewall inspection and changes", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  target.network = { error: "Cannot determine UFW status" };

  // Act
  await install(target, undefined, true);

  // Assert
  expect(target.calls).toEqual([[config, adminPassword, []]]);
});

test("interactive installation opens only the missing public port without prompting", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  target.network = inspectUfw(
    "Status: active\n80/tcp   ALLOW   Anywhere\n443/tcp (v6)   ALLOW   Anywhere (v6)",
  );
  const terminal = new Terminal();

  // Act
  await install(target, terminal);

  // Assert
  expect(terminal.fields).toEqual([]);
  expect(target.calls).toEqual([[config, adminPassword, [443]]]);
});

test("unattended installation opens HTTP and HTTPS by default", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  target.network = inspectUfw("Status: active\n22/tcp ALLOW Anywhere");

  // Act
  await install(target, undefined);

  // Assert
  expect(target.calls).toEqual([[config, adminPassword, [80, 443]]]);
});

test("installation leaves inactive UFW alone", async () => {
  // Arrange
  const target = new Target({ ...config, adminPassword });
  target.network = inspectUfw("Status: inactive");

  // Act
  await install(target, undefined);

  // Assert
  expect(target.calls).toEqual([[config, adminPassword, []]]);
});

test("repeating installation with both UFW rules makes no changes", async () => {
  // Arrange
  const target = new Target(config, true);
  target.network = inspectUfw(
    "Status: active\n80/tcp   ALLOW   Anywhere\n443/tcp   ALLOW   Anywhere",
  );

  // Act
  await install(target, undefined);

  // Assert
  expect(target.calls).toEqual([[config, undefined, []]]);
});

test("an explicit restriction is never replaced by an allow rule", () => {
  // Arrange
  const status = "Status: active\n443/tcp DENY Anywhere";

  // Act
  const result = inspectUfw(status);

  // Assert
  expect(result).toHaveProperty("error");
});
