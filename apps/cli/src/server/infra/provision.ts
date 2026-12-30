import { exists, InstallationError, type Progress, run } from "./commands.ts";
import {
  caddyBinary,
  caddyHome,
  caddyVersion,
  containerfile,
  credentials,
  data,
  settings,
} from "./units.ts";

const home = data + "/home";

export function userUnits(uid: string): string {
  return "/etc/containers/systemd/users/" + uid;
}

function directory(
  path: string,
  mode: string,
  owner = "root",
  group = "root",
): void {
  run(
    "bin/install",
    ["-d", "-m", mode, "-o", owner, "-g", group, path],
    "Cannot prepare " + path,
  );
}

function account(name: "regulik" | "caddy", path: string): string {
  const lookup = () =>
    run("bin/getent", ["passwd", name], "Cannot inspect " + name + " account", [
      2,
    ]);
  let entry = lookup();
  if (!entry) {
    run("sbin/useradd", [
      "--system",
      "--user-group",
      "--no-create-home",
      "--home-dir",
      path,
      "--shell",
      "/usr/sbin/nologin",
      ...(name === "regulik" ? ["--add-subids-for-system"] : []),
      name,
    ], "Cannot create " + name + " user");
    entry = lookup();
  }

  const [login, , uid, gid, , dir, shell] = entry.split(":");
  const group = run(
    "bin/getent",
    ["group", name],
    "Cannot inspect " + name + " group",
    [2],
  );
  if (
    login !== name || !uid || !/^[1-9][0-9]{0,2}$/.test(uid) || !gid ||
    gid === "0" || group.split(":")[2] !== gid || dir !== path ||
    shell !== "/usr/sbin/nologin"
  ) {
    throw new InstallationError(
      "Existing " + name +
        " account conflicts with the dedicated Regulik service user",
    );
  }
  return uid;
}

function checkSubids(uid: string): void {
  for (const file of ["/etc/subuid", "/etc/subgid"]) {
    const assigned = exists(file) &&
      Deno.readTextFileSync(file).split("\n").some((line) => {
        const [name, start, count] = line.split(":");
        return (name === "regulik" || name === uid) && Number(start) > 0 &&
          Number(count) >= 65536;
      });
    if (!assigned) {
      throw new InstallationError(
        "Assign regulik at least 65536 subordinate IDs in " + file +
          " before retrying",
      );
    }
  }
}

// SHA-512 from the upstream caddy_2.10.2_checksums.txt release manifest.
const caddyArchives = {
  amd64:
    "747df7ee74de188485157a383633a1a963fd9233b71fbb4a69ddcbcc589ce4e2cc82dacf5dbbe136cb51d17e14c59daeb5d9bc92487610b0f3b93680b2646546",
  arm64:
    "6ce061a690312ab38367df3c5d5f89a2e4a263e7300d300d87356211bb81e79b15933e6d6203e03fbf26f15cc0311f264805f336147dbdd24938d84b57a4421c",
};

async function installCaddy(progress: Progress): Promise<void> {
  if (exists(caddyBinary)) return;

  const arch = Deno.build.arch === "aarch64" ? "arm64" : "amd64";
  const url =
    `https://github.com/caddyserver/caddy/releases/download/v${caddyVersion}/caddy_${caddyVersion}_linux_${arch}.tar.gz`;
  const staging = Deno.makeTempDirSync({ dir: "/usr/local/lib/regulik" });
  try {
    const file = staging + "/caddy.tar.gz";
    await progress.run("Downloading Caddy", "bin/curl", [
      "-q",
      "--fail",
      "--silent",
      "--location",
      "--proto",
      "=https",
      "--max-time",
      "180",
      "--max-filesize",
      "67108864",
      "-o",
      file,
      url,
    ], "Cannot download Caddy");
    const digest =
      run("bin/sha512sum", [file], "Cannot verify Caddy").split(" ")[0];
    if (digest !== caddyArchives[arch]) {
      throw new InstallationError("Caddy archive checksum mismatch");
    }

    run(
      "bin/tar",
      ["-xzf", file, "--no-same-owner", "-C", staging, "caddy"],
      "Cannot unpack Caddy",
    );
    Deno.chmodSync(staging + "/caddy", 0o755);
    Deno.renameSync(staging + "/caddy", caddyBinary);
  } finally {
    Deno.removeSync(staging, { recursive: true });
  }
}

export async function prepareSystem(
  progress: Progress,
): Promise<{ uid: string; caddyUid: string }> {
  if (
    [
      "/usr/bin/podman",
      "/usr/bin/curl",
      "/usr/bin/newuidmap",
      "/usr/bin/newgidmap",
      "/usr/bin/slirp4netns",
      "/usr/bin/fuse-overlayfs",
      "/usr/bin/dbus-daemon",
      "/usr/lib/systemd/user/dbus.socket",
      "/etc/ssl/certs/ca-certificates.crt",
    ].some((path) => !exists(path))
  ) {
    await progress.run(
      "Updating package lists",
      "bin/apt-get",
      ["update"],
      "Cannot update package index",
    );
    await progress.run(
      "Installing Podman and system dependencies",
      "bin/apt-get",
      [
        "install",
        "-y",
        "podman",
        "uidmap",
        "dbus-user-session",
        "slirp4netns",
        "fuse-overlayfs",
        "curl",
        "ca-certificates",
      ],
      "Cannot install rootless Podman and HTTPS tools",
    );
  }
  progress.step("Preparing service accounts and storage");
  const uid = account("regulik", home);
  const caddyUid = account("caddy", caddyHome);
  if (uid === caddyUid) {
    throw new InstallationError("Caddy and regulik must have different UIDs");
  }
  checkSubids(uid);

  directory(settings, "0711");
  directory(credentials, "0710", "root", "regulik");
  directory(data, "0711");
  for (const dir of [home, data + "/control", data + "/artifacts"]) {
    directory(dir, "0700", "regulik", "regulik");
  }
  directory(data + "/routes", "0750", "regulik", "caddy");
  directory(userUnits(uid), "0755");
  directory("/usr/local/lib/regulik", "0755");
  await installCaddy(progress);

  run(
    "bin/loginctl",
    ["enable-linger", "regulik"],
    "Cannot enable user services at boot",
  );
  run(
    "bin/systemctl",
    ["start", "user@" + uid + ".service"],
    "Cannot start regulik user manager",
  );
  return { uid, caddyUid };
}

export async function prepareImage(
  progress: Progress,
  uid: string,
  image: string,
  sources: Record<string, string>,
): Promise<void> {
  const runtime = "/run/user/" + uid;
  const podman = (args: string[]) => [
    "-u",
    "regulik",
    "--",
    "/usr/bin/env",
    "HOME=" + home,
    "XDG_RUNTIME_DIR=" + runtime,
    "DBUS_SESSION_BUS_ADDRESS=unix:path=" + runtime + "/bus",
    "/usr/bin/podman",
    ...args,
  ];
  if (
    run(
      "sbin/runuser",
      podman(["images", "-q", image]),
      "Cannot inspect rootless Podman storage",
    )
  ) return;

  const context = Deno.makeTempDirSync({ dir: "/var/tmp" });
  try {
    for (const [path, content] of Object.entries(sources)) {
      const file = context + "/" + path;
      Deno.mkdirSync(file.slice(0, file.lastIndexOf("/")), { recursive: true });
      Deno.writeTextFileSync(file, content);
    }
    Deno.writeTextFileSync(context + "/Containerfile", containerfile);
    // The build context contains only public release inputs, never credentials.
    run("bin/chmod", ["-R", "a+rX", context], "Cannot prepare build inputs");
    await progress.run(
      "Building the Regulik image (the first build can take several minutes)",
      "sbin/runuser",
      podman(["build", "-t", image, context]),
      "Cannot build the rootless Regulik image. Check registry and npm access",
    );
  } finally {
    Deno.removeSync(context, { recursive: true });
  }
}
