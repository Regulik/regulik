const targets = {
  "darwin-arm64": "aarch64-apple-darwin",
  "darwin-amd64": "x86_64-apple-darwin",
  "linux-arm64": "aarch64-unknown-linux-gnu",
  "linux-amd64": "x86_64-unknown-linux-gnu",
} as const;

type Platform = keyof typeof targets;

function platform(value: string): Platform {
  for (const key of Object.keys(targets)) {
    if (key === value) return key as Platform;
  }
  throw new Error("Unsupported platform: " + value);
}

function command(
  program: string,
  args: string[],
  env: Record<string, string> = {},
) {
  const result = new Deno.Command(program, {
    args,
    env,
    stderr: "inherit",
    stdout: "piped",
  }).outputSync();
  if (!result.success) throw new Error(program + " failed: " + args.join(" "));
  return new TextDecoder().decode(result.stdout).trim();
}

const native = platform(
  Deno.build.os + "-" +
    (Deno.build.arch === "aarch64"
      ? "arm64"
      : Deno.build.arch === "x86_64"
      ? "amd64"
      : "unsupported"),
);
const [action, flag, value] = Deno.args;
if (
  Deno.args.length !== 1 &&
  (Deno.args.length !== 3 || flag !== "--platform" || !value ||
    !["build", "package", "platform-checksum"].includes(action ?? ""))
) throw new Error("Expected --platform <os-arch>");

const selected = value ? platform(value) : native;
const all = Object.keys(targets).map(platform);
const commit = command("git", ["rev-parse", "--short=12", "HEAD"]);
const tags = command("git", ["tag", "--points-at", "HEAD", "--list", "v*"])
  .split("\n");
const tag = Deno.env.get("GITHUB_REF_TYPE") === "tag"
  ? Deno.env.get("GITHUB_REF_NAME")
  : tags.find((t) => /^v\d+\.\d+\.\d+$/.test(t));
if (
  tag &&
  (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) ||
    !tags.includes(tag))
) throw new Error("Expected a vX.Y.Z tag on HEAD");
const version = tag?.slice(1) ?? "0.0.0";
const info = { version, commit };

function binary(p: Platform) {
  return "dist/" + p + "/ruli";
}

// Only ship tracked build inputs. Never include a working directory,
// credentials, node_modules, or untracked files in the privileged installer.
function serverSources() {
  const files = command("git", [
    "ls-files",
    "-z",
    "--",
    "package.json",
    "package-lock.json",
    "apps/control/src",
    "apps/control/migrations",
    "apps/gateway/src",
    "apps/gateway/config.capnp",
    "packages/contracts",
    "packages/api/*.ts",
    "packages/api/generated/gateway/index.js",
  ]);
  return Object.fromEntries(
    files.split("\0").filter(Boolean).map(
      (path) => [path, Deno.readTextFileSync(path)],
    ),
  );
}

function build(p: Platform) {
  if (Deno.version.deno !== "2.9.9") throw new Error("Use Deno 2.9.9");
  const dir = "dist/" + p;
  Deno.mkdirSync(dir, { recursive: true });
  const linux = p.startsWith("linux-");
  const entry = dir + "/entry.ts";
  Deno.writeTextFileSync(
    entry,
    'import {main} from "../../apps/cli/src/main.ts";\nawait main(' +
      JSON.stringify(info) +
      (linux ? "," + JSON.stringify(serverSources()) : "") + ");\n",
  );
  command(Deno.execPath(), [
    "compile",
    "--config",
    "tools/release/compile.json",
    "--lock=tools/release/deno.lock",
    "--frozen",
    "--exclude-unused-npm",
    "--target",
    targets[p],
    "--no-prompt",
    "--allow-sys=uid",
    "--allow-env=HOME,XDG_CONFIG_HOME,CI,REGULIK_DEPLOY_TOKEN,REGULIK_URL",
    "--allow-net",
    "--allow-read",
    "--allow-write",
    linux
      ? "--allow-run=git,/usr/bin/stat,/usr/bin/apt-get,/usr/bin/install,/usr/bin/getent,/usr/sbin/useradd,/usr/sbin/ufw,/usr/bin/loginctl,/usr/sbin/runuser,/usr/bin/chmod,/usr/bin/tar,/usr/bin/sha512sum,/usr/bin/systemctl,/usr/bin/curl"
      : "--allow-run=git",
    "--output",
    binary(p),
    entry,
  ], { DENO_NO_PACKAGE_JSON: "1" });
  Deno.writeTextFileSync(dir + "/build.json", JSON.stringify(info));
}

function verify() {
  const path = binary(native);
  const data = JSON.parse(command(path, ["version", "--json"]));
  if (
    command(path, ["--version"]) !== "ruli " + version ||
    data.version !== version || data.commit !== commit ||
    data.platform + "-" + data.architecture !== native ||
    !command(path, ["--help"]).includes("deploy") ||
    !command(path, ["server", "install", "--help"]).includes(
      "--non-interactive",
    ) ||
    !command(path, ["host", "--help"]).includes("add") ||
    !command(path, ["host", "add", "--help"]).includes("--url")
  ) throw new Error("Invalid CLI build");
  console.log("Verified", native, version, commit);
}

const release = "dist/release";

function archive(p: Platform) {
  return "ruli_" + version + "_" + p.replace("-", "_") + ".tar.gz";
}

function pack(p: Platform) {
  const dir = "dist/" + p;
  if (Deno.readTextFileSync(dir + "/build.json") !== JSON.stringify(info)) {
    throw new Error("Rebuild " + p);
  }
  Deno.mkdirSync(release, { recursive: true });
  const path = release + "/" + archive(p);
  command("tar", ["-czf", path, "LICENSE", "README.md", "-C", dir, "ruli"], {
    COPYFILE_DISABLE: "1",
  });
  const sizes = [p, Deno.statSync(binary(p)).size, Deno.statSync(path).size]
    .join(" ");
  Deno.writeTextFileSync("dist/" + p + ".sizes", sizes + "\n");
  console.log(sizes);
}

async function asset(name: string) {
  const path = release + "/" + name;
  if (!Deno.lstatSync(path).isFile) throw new Error("Expected file " + path);

  const bytes = Deno.readFileSync(path);
  if (!bytes.length) throw new Error("Empty release file " + name);

  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(
    new Uint8Array(digest),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  return { name, size: bytes.length, digest: "sha256:" + hex };
}

async function manifest() {
  const names = [
    ...all.map(archive),
    "checksums.txt",
    "checksums.txt.sigstore.json",
    "install.sh",
  ];
  const entries = Array.from(Deno.readDirSync(release));
  if (entries.some((entry) => !names.includes(entry.name))) {
    throw new Error("Unexpected release files");
  }

  const assets = [];
  for (const name of names) assets.push(await asset(name));
  return assets;
}

function checksumKey(p: Platform) {
  return "SHA256_" + p.replace("-", "_").toUpperCase();
}

async function checksums(source: "local" | "download") {
  const lines = [];
  for (const p of all) {
    const { name, digest } = await asset(archive(p));
    if (source === "download") {
      const expected = Deno.env.get(checksumKey(p));
      if (!expected) throw new Error("Missing build checksum for " + name);
      if (expected !== digest) {
        throw new Error("Build checksum mismatch for " + name);
      }
    }

    lines.push(digest.slice("sha256:".length) + "  " + name);
  }
  Deno.copyFileSync("distribution/install.sh", release + "/install.sh");
  Deno.writeTextFileSync(release + "/checksums.txt", lines.join("\n") + "\n");
}

switch (action) {
  case "manifest":
    console.log(JSON.stringify(await manifest()));
    break;
  case "package":
    if (value) pack(selected);
    else {
      for (const p of all) pack(p);
      await checksums("local");
    }
    break;
  case "platform-checksum": {
    if (!value) throw new Error("Expected --platform <os-arch>");
    const { digest } = await asset(archive(selected));
    console.log(checksumKey(selected) + "=" + digest);
    break;
  }
  case "checksums":
    await checksums("download");
    break;
  case "build":
    build(selected);
    break;
  case "build-all":
    for (const p of all) build(p);
    break;
  case "verify":
    verify();
    break;
  case "install":
    build(native);
    verify();
    console.log(
      command("sh", [
        "distribution/install.sh",
        "--local",
        Deno.cwd() + "/" + binary(native),
        "--version",
        version,
        "--no-modify-path",
      ]),
    );
    break;
  default:
    throw new Error("Unknown action");
}
