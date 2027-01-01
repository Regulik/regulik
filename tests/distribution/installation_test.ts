import { strict as assert } from "node:assert";

function fixture() {
  const home = Deno.makeTempDirSync();
  const bin = home + "/.local/bin/ruli";
  const path = home + "/tools";
  Deno.mkdirSync(path);
  function script(file: string, body: string) {
    Deno.writeTextFileSync(file, "#!/bin/sh\nset -eu\n" + body + "\n", {
      mode: 0o755,
    });
  }
  script(
    path + "/curl",
    `
    while [ "$1" != -o ]; do shift; done
    case "$3" in
      -w) echo "https://github.com/Regulik/regulik/releases/tag/v$LATEST" ;;
      *) cp "$RELEASE_DIR/\${3##*/}" "$2" ;;
    esac
  `,
  );
  script(path + "/cosign", "exit 1");
  function release(version: string, body = 'echo "ruli ' + version + '"') {
    const os = Deno.build.os;
    const arch = Deno.build.arch === "aarch64" ? "arm64" : "amd64";
    const name = "ruli_" + version + "_" + os + "_" + arch + ".tar.gz";
    script(home + "/ruli", body);
    const archive = home + "/" + name;
    const tar = new Deno.Command("tar", {
      args: ["-czf", archive, "-C", home, "ruli"],
    }).outputSync();
    assert.equal(tar.code, 0);
    const sum = new Deno.Command(os === "darwin" ? "shasum" : "sha256sum", {
      args: os === "darwin" ? ["-a", "256", archive] : [archive],
    }).outputSync();
    const digest = new TextDecoder().decode(sum.stdout).split(" ")[0];
    Deno.writeTextFileSync(
      home + "/checksums.txt",
      digest + "  " + name + "\n",
    );
    Deno.writeTextFileSync(home + "/checksums.txt.sigstore.json", "invalid");
    return archive;
  }
  function install(
    args: string[] = [],
    latest = "1.0.0",
    location: Record<string, string> = { HOME: home },
  ) {
    const result = new Deno.Command("/bin/sh", {
      args: ["distribution/install.sh", ...args],
      clearEnv: true,
      env: {
        PATH: path + ":/usr/bin:/bin",
        RELEASE_DIR: home,
        ...location,
        CI: "true",
        SHELL: "/bin/zsh",
        LATEST: latest,
      },
    }).outputSync();
    return {
      code: result.code,
      stdout: new TextDecoder().decode(result.stdout),
      stderr: new TextDecoder().decode(result.stderr),
    };
  }
  return {
    bin,
    home,
    path,
    install,
    release,
    script,
    [Symbol.dispose]() {
      Deno.removeSync(home, { recursive: true });
    },
  };
}

Deno.test("latest installs into a new local bin directory without modifying the CI profile", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");

  // Act
  const result = f.install();

  // Assert
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /export PATH/);
  assert.throws(() => Deno.statSync(f.home + "/.zshrc"), Deno.errors.NotFound);
  assert.deepEqual(
    [...Deno.readDirSync(f.home + "/.local/bin")].map((e) => e.name),
    ["ruli"],
  );
});

Deno.test("latest accepts a version with leading zeros", () => {
  // Arrange
  using f = fixture();
  f.release("2027.01.01");

  // Act
  const result = f.install([], "2027.01.01");

  // Assert
  assert.equal(result.code, 0, result.stderr);
  assert.match(Deno.readTextFileSync(f.bin), /2027\.01\.01/);
});

Deno.test("reinstalling a pinned version preserves its inode", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");
  assert.equal(f.install().code, 0);
  const before = Deno.statSync(f.bin);

  // Act
  const result = f.install(["--version", "1.0.0"], "2.0.0");

  // Assert
  assert.equal(result.code, 0);
  assert.equal(Deno.statSync(f.bin).ino, before.ino);
});

Deno.test("latest upgrades an existing installation", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");
  assert.equal(f.install().code, 0);
  f.release("1.1.0");

  // Act
  const result = f.install([], "1.1.0");

  // Assert
  assert.equal(result.code, 0, result.stderr);
  assert.match(Deno.readTextFileSync(f.bin), /1\.1\.0/);
});

for (
  const scenario of [
    "archive",
    "checksum",
    "network",
    "signature",
    "smoke",
    "downgrade",
    "lock",
    "architecture",
  ]
) {
  Deno.test(
    "preserves the installed executable on " + scenario + " failure",
    () => {
      // Arrange
      using f = fixture();
      f.release("1.0.0");
      assert.equal(f.install().code, 0);
      const original = Deno.readTextFileSync(f.bin);
      const archive = f.release(
        "2.0.0",
        scenario === "smoke" ? "exit 1" : undefined,
      );
      if (scenario === "archive") Deno.writeTextFileSync(archive, "broken");
      if (scenario === "checksum") {
        Deno.writeTextFileSync(f.home + "/checksums.txt", "bad");
      }
      if (scenario === "network") {
        f.script(f.path + "/curl", "exit 1");
      }
      if (scenario === "lock") {
        Deno.mkdirSync(f.home + "/.local/bin/.ruli-install.lock");
      }
      if (scenario === "architecture") {
        f.script(
          f.path + "/uname",
          'if [ "$1" = -m ]; then echo armv7; else echo Linux; fi',
        );
      }

      // Act
      const result = f.install(
        scenario === "signature" ? ["--verify-signature"] : [],
        scenario === "downgrade" ? "0.9.0" : "2.0.0",
      );

      // Assert
      assert.notEqual(result.code, 0);
      assert.equal(Deno.readTextFileSync(f.bin), original);
    },
  );
}

Deno.test("a conflicting executable on PATH triggers a warning", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");
  f.script(f.path + "/ruli", "exit 1");

  // Act
  const result = f.install();

  // Assert
  assert.equal(result.code, 0);
  assert.match(result.stderr, /PATH resolves ruli/);
});

Deno.test("a blocked destination never invokes sudo", () => {
  // Arrange
  using f = fixture();
  Deno.writeTextFileSync(f.home + "/.local", "blocked");
  f.script(f.path + "/sudo", 'touch "$HOME/sudo-called"');

  // Act
  const result = f.install();

  // Assert
  assert.notEqual(result.code, 0);
  assert.throws(
    () => Deno.statSync(f.home + "/sudo-called"),
    Deno.errors.NotFound,
  );
});

Deno.test("an explicitly pinned older version can replace the current release", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");
  assert.equal(f.install().code, 0);
  f.release("0.9.0");

  // Act
  const result = f.install(["--version", "0.9.0"]);

  // Assert
  assert.equal(result.code, 0, result.stderr);
  assert.match(Deno.readTextFileSync(f.bin), /0\.9\.0/);
});

Deno.test("repeated PATH setup preserves an existing shell entry", () => {
  // Arrange
  using f = fixture();
  f.release("1.0.0");
  const entry = 'export PATH="$HOME/.local/bin:$PATH"\n';
  Deno.writeTextFileSync(f.home + "/.zshrc", entry);
  assert.equal(f.install().code, 0);

  // Act
  const result = f.install();

  // Assert
  assert.equal(result.code, 0);
  assert.equal(Deno.readTextFileSync(f.home + "/.zshrc"), entry);
});

for (const scenario of ["install", "upgrade", "reinstall"]) {
  Deno.test("custom directory without HOME supports " + scenario, () => {
    // Arrange
    using f = fixture();
    const dir = f.home + "/custom bin";
    const location = { REGULIK_INSTALL_DIR: dir };
    f.release("1.0.0");
    if (scenario !== "install") {
      Deno.mkdirSync(dir);
      f.script(
        dir + "/ruli",
        scenario === "upgrade" ? "echo ruli 0.9.0" : "echo ruli 1.0.0",
      );
    }

    // Act
    const result = f.install([], "1.0.0", location);

    // Assert
    assert.equal(result.code, 0, result.stderr);
    assert.match(Deno.readTextFileSync(dir + "/ruli"), /1\.0\.0/);
    assert.equal(result.stderr, "");
    assert.ok(result.stdout.includes("Add " + dir + " to PATH"));
  });
}

Deno.test("missing HOME requires an explicit install directory", () => {
  // Arrange
  using f = fixture();

  // Act
  const result = f.install([], "1.0.0", {});

  // Assert
  assert.notEqual(result.code, 0);
  assert.match(result.stderr, /Set REGULIK_INSTALL_DIR/);
});
