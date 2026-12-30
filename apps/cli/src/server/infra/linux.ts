import { exists, InstallationError, Progress, run } from "./commands.ts";
import { prepareImage, prepareSystem, userUnits } from "./provision.ts";
import {
  type FirewallPlan,
  inspectUfw,
  type WebPort,
  webPorts,
} from "../domain/firewall.ts";
import { Input, Secret } from "jsr:@cliffy/prompt@1.3.1";
import * as v from "valibot";
import { supportsRelease } from "../domain/platform.ts";
import {
  type Answers,
  type Configuration,
  configuration,
  type Field,
  input,
  type Password,
} from "../domain/configuration.ts";
import {
  type Host,
  install,
  type Installer,
  type InstallOptions,
  type Outcome,
  type Questions,
} from "../service/install.ts";
import {
  caddyfile,
  caddyService,
  caddyUnit,
  credentials,
  data,
  type ServiceName,
  serviceNames,
  settings,
  units,
} from "./units.ts";

const statePath = settings + "/installation.json";
const imagePath = settings + "/image";
const passwordPath = credentials + "/admin-password";
const system = "/etc/containers/systemd";

class Terminal implements Questions {
  ask(field: Field): Promise<string> {
    if (field === "adminPassword") {
      return Secret.prompt({
        message: "Administrator password",
        writer: Deno.stderr,
      });
    }

    const labels = {
      adminEmail: "Administrator email",
      deployHostname: "Deploy hostname",
      applicationsDomain: "Applications domain (without *.)",
    };
    return Input.prompt({ message: labels[field], writer: Deno.stderr });
  }
}

function read(path: string, secret = false): string {
  const stat = Deno.lstatSync(path);
  if (
    !stat.isFile || stat.size > (secret ? 1024 : 16384) ||
    (secret && ![0o400, 0o600].includes((stat.mode ?? 0) & 0o777))
  ) {
    throw new InstallationError(
      secret
        ? "Expected a private password file (mode 0600 or 0400)"
        : "Expected a regular JSON file up to 16 KiB",
    );
  }
  return Deno.readTextFileSync(path);
}

// Only the root-owned parent directories are writable by the installer.
// Replace each file atomically without following an existing destination link.
function write(
  path: string,
  value: string,
  owner = "root",
  mode = 0o400,
): void {
  const temp = Deno.makeTempFileSync({
    dir: path.slice(0, path.lastIndexOf("/")),
  });
  try {
    Deno.writeTextFileSync(temp, value);
    if (owner !== "root") Deno.chownSync(temp, Number(owner), null);
    Deno.chmodSync(temp, mode);
    Deno.renameSync(temp, path);
  } finally {
    if (exists(temp)) Deno.removeSync(temp);
  }
}

async function health(
  progress: Progress,
  url: string,
  expected: string,
  service: string,
): Promise<void> {
  const message = "Health check failed for " + service +
    ". Check journalctl " +
    (service === "caddy" ? "-u " : "_SYSTEMD_USER_UNIT=") +
    "regulik-" + service + ".service";
  const address = new URL(url);
  const body = await progress.run(
    service === "caddy"
      ? "Waiting for HTTPS and the TLS certificate"
      : "Checking " + service + " readiness",
    "bin/curl",
    [
      "-q",
      "--fail",
      "--silent",
      "--max-filesize",
      "1024",
      ...(address.protocol === "https:"
        ? ["--resolve", address.hostname + ":443:127.0.0.1"]
        : []),
      "--retry",
      "30",
      "--retry-all-errors",
      "--retry-delay",
      "2",
      "--retry-max-time",
      "90",
      "--max-time",
      "5",
      url,
    ],
    message,
    true,
  );
  if (body !== expected) throw new InstallationError(message);
}

function checkPorts(): { error: string } | undefined {
  for (const port of webPorts) {
    for (const hostname of ["0.0.0.0", "::"]) {
      try {
        Deno.listen({ hostname, port }).close();
      } catch (error) {
        if (
          hostname === "::" &&
          (error instanceof Deno.errors.AddrNotAvailable ||
            error instanceof Deno.errors.NotSupported)
        ) continue;
        if (error instanceof Deno.errors.AddrInUse) {
          return {
            error: "TCP port " + port +
              " is already in use. Free the port before installing Regulik",
          };
        }
        return { error: "Cannot bind TCP port " + port + " on " + hostname };
      }
    }
  }
  return undefined;
}

function firewall(): FirewallPlan {
  if (!exists("/usr/sbin/ufw")) return { missing: [] };
  return inspectUfw(run("sbin/ufw", ["status"], "Cannot inspect UFW"));
}

function configureUfw(ports: readonly WebPort[]): void {
  if (!ports.length) return;

  // Package installation and image builds can take minutes. Recheck
  // the firewall before applying the planned changes.
  const current = firewall();
  if ("error" in current) throw new InstallationError(current.error);
  for (const port of current.missing) {
    if (!ports.includes(port)) {
      throw new InstallationError("UFW rules changed. Retry installation");
    }
    run(
      "sbin/ufw",
      ["allow", port + "/tcp"],
      "Cannot allow TCP " + port + " in UFW. Check ufw status before retrying",
    );
  }
  const after = firewall();
  if ("error" in after || after.missing.length) {
    throw new InstallationError(
      "Could not verify UFW rules. Check ufw status before retrying",
    );
  }
}

class Machine implements Host {
  readonly #progress: Progress;
  readonly #path: string | undefined;
  readonly #image: string;
  readonly #sources: Record<string, string>;

  constructor(
    path: string | undefined,
    commit: string,
    sources: Record<string, string>,
    progress: Progress,
  ) {
    this.#progress = progress;
    this.#path = path;
    this.#image = "localhost/regulik:" + commit;
    this.#sources = sources;
  }

  inspect() {
    if (
      [...serviceNames, "regulik-caddy"].some((name) =>
        exists(system + "/" + name + ".container")
      )
    ) {
      return {
        error:
          "Existing system Quadlets detected. This installer requires a clean VM or a rootless installation",
      };
    }
    if (exists(imagePath) && read(imagePath) !== this.#image) {
      return {
        error:
          "A different Regulik build is installed. Retry with the original ruli version",
      };
    }
    if (
      !exists(imagePath) &&
      (exists(data + "/control/control.db") ||
        exists(caddyUnit))
    ) {
      return {
        error: "Refusing to overwrite an unmanaged Regulik installation",
      };
    }

    const supplied = v.safeParse(
      input,
      this.#path === undefined ? {} : JSON.parse(read(this.#path)),
    );
    if (!supplied.success) {
      return {
        error:
          "Invalid installation configuration. Expected deployHostname, applicationsDomain, adminEmail and optional passwordFile",
      };
    }

    const { passwordFile, ...values } = supplied.output;
    const answers: Answers = { ...values };
    if (exists(statePath)) {
      const stored = v.safeParse(configuration, JSON.parse(read(statePath)));
      if (!stored.success) {
        return { error: "Invalid saved installation configuration" };
      }
      for (
        const key of [
          "deployHostname",
          "applicationsDomain",
          "adminEmail",
        ] as const
      ) {
        if (values[key] !== undefined && values[key] !== stored.output[key]) {
          return { error: "Conflicting installation field: " + key };
        }
        answers[key] = stored.output[key];
      }
    }

    const initialized = exists(settings + "/initialized");
    if (
      initialized &&
      (!exists(statePath) || !exists(data + "/control/control.db") ||
        !exists(credentials + "/auth-secret"))
    ) {
      return {
        error:
          "Incomplete existing installation. Restore configuration, database and credentials before retrying",
      };
    }
    if (!initialized) {
      const file = exists(passwordPath) ? passwordPath : passwordFile;
      if (file !== undefined) {
        answers.adminPassword = read(file, true).replace(/\r?\n$/, "");
      }
    }

    return { answers, initialized };
  }

  checkPorts(): { error: string } | undefined {
    this.#progress.step("Checking TCP ports 80 and 443");
    const managed = exists(imagePath) &&
      exists(caddyUnit) &&
      run(
          "bin/systemctl",
          ["is-active", "regulik-caddy.service"],
          "Cannot determine Caddy status",
          [3, 4],
        ) === "active";
    return managed ? undefined : checkPorts();
  }

  firewall(): FirewallPlan {
    return firewall();
  }

  async apply(
    config: Configuration,
    password: Password | undefined,
    ports: readonly WebPort[],
  ): Promise<void> {
    const progress = this.#progress;
    const { uid, caddyUid } = await prepareSystem(progress);
    await prepareImage(progress, uid, this.#image, this.#sources);
    progress.step("Configuring systemd services");

    write(imagePath, this.#image);
    write(statePath, JSON.stringify(config));
    const path = settings + "/Caddyfile";
    const next = caddyfile(config);
    const changed = !exists(path) || read(path) !== next;
    if (changed) write(path, next, caddyUid);
    write(credentials + "/control-origin", config.deployHostname, uid);
    write(credentials + "/apps-domain", config.applicationsDomain, uid);

    if (!exists(credentials + "/auth-secret")) {
      const bytes = crypto.getRandomValues(new Uint8Array(48));
      write(
        credentials + "/auth-secret",
        btoa(String.fromCharCode(...bytes)),
        uid,
      );
    }
    if (password !== undefined) {
      write(credentials + "/admin-email", config.adminEmail, uid);
      write(passwordPath, password, uid);
    }

    const services = units(uid, this.#image);
    for (const [name, unit] of Object.entries(services)) {
      write(userUnits(uid) + "/" + name + ".container", unit, "root", 0o644);
    }

    write(caddyUnit, caddyService, "root", 0o644);
    run("bin/systemctl", ["daemon-reload"], "Cannot reload system services");

    const userManager = ["--user", "--machine=regulik@.host"];
    run(
      "bin/systemctl",
      [...userManager, "daemon-reload"],
      "Cannot reload user Quadlet units",
    );
    async function start(name: ServiceName): Promise<void> {
      await progress.run(
        "Starting " + name,
        "bin/systemctl",
        [...userManager, "start", name + ".service"],
        "Cannot start " + name +
          ". Check journalctl -b --no-pager _SYSTEMD_USER_UNIT=" +
          name + ".service + USER_UNIT=" + name + ".service",
      );
    }

    await start("regulik-control");
    await health(
      progress,
      "http://127.0.0.1:3000/health",
      '{"status":"ok"}',
      "control",
    );
    write(settings + "/initialized", "1");
    for (const file of [passwordPath, credentials + "/admin-email"]) {
      if (exists(file)) Deno.removeSync(file);
    }

    await start("regulik-runtime");
    await health(
      progress,
      "http://127.0.0.1:8081/_internal/health",
      "OK",
      "runtime",
    );
    if (ports.length) progress.step("Configuring UFW");
    configureUfw(ports);
    run(
      "bin/systemctl",
      ["enable", "regulik-caddy.service"],
      "Cannot enable Caddy at boot",
    );
    await progress.run("Starting Caddy", "bin/systemctl", [
      changed ? "restart" : "start",
      "regulik-caddy.service",
    ], "Cannot start Caddy. Check journalctl -u regulik-caddy");
    await health(
      progress,
      "https://" + config.deployHostname + "/health",
      '{"status":"ok"}',
      "caddy",
    );
  }
}

export class LinuxInstaller implements Installer {
  readonly #commit: string;
  readonly #sources: Record<string, string> | undefined;

  constructor(commit: string, sources?: Record<string, string>) {
    this.#commit = commit;
    this.#sources = sources;
  }

  async install(options: InstallOptions): Promise<Outcome> {
    let phase = "checking operating system";
    try {
      if (Deno.build.os !== "linux" || !this.#sources) {
        return { error: "Run the Linux ruli release on the target VM" };
      }
      if (Deno.uid() !== 0) {
        return { error: "Run ruli server install as root on the target VM" };
      }

      const os = Deno.readTextFileSync("/etc/os-release");
      if (
        !supportsRelease(os) ||
        !exists("/run/systemd/system") ||
        run(
            "bin/stat",
            ["-f", "-c", "%T", "/sys/fs/cgroup"],
            "Cannot check cgroups",
          ) !== "cgroup2fs"
      ) {
        return {
          error:
            "Requires Ubuntu 24.04, Ubuntu 26.04 or Debian 13 with systemd and cgroups v2",
        };
      }

      phase = "locking installation";
      using lock = Deno.openSync("/run/regulik-install.lock", {
        write: true,
        create: true,
        mode: 0o600,
      });
      if (!lock.tryLockSync(true)) {
        return { error: "Another installation is running" };
      }

      phase = "reading installation settings or applying configuration";
      const machine = new Machine(
        options.config,
        this.#commit,
        this.#sources,
        new Progress(options.progress),
      );
      return await install(
        machine,
        options.interactive ? new Terminal() : undefined,
        options.skipFirewall,
      );
    } catch (error) {
      return {
        error: error instanceof InstallationError
          ? error.message
          : `Installation failed while ${phase} (${
            error instanceof Error ? error.name : "unknown error"
          }). Check permissions and configuration files`,
      };
    }
  }
}
