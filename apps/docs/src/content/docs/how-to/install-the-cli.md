---
title: Install ruli
description: Install, update or pin the ruli command-line tool.
---

`ruli` runs on macOS and glibc Linux, ARM64 or AMD64. It needs neither Deno nor
Node.js.

```sh
curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh | sh
```

The binary goes to `~/.local/bin`. If that directory is not on your `PATH`, run
`export PATH="$HOME/.local/bin:$PATH"`. The installer edits shell settings only
after you confirm.

Run the same command again to update.

By default, macOS builds use an ad-hoc signature and skip Apple notarization.
If you download the archive in a browser, Gatekeeper may block the first launch.
The installer's `--verify-signature` option checks the release with Sigstore
independently of Apple's checks.

## Options

Pass options after `sh -s --`:

```sh
curl -fsSL https://github.com/Regulik/regulik/releases/latest/download/install.sh |
  sh -s -- --no-modify-path
```

| Option               | Effect                                              |
| -------------------- | --------------------------------------------------- |
| `--version <x.y.z>`  | Install a published version. Pin it in CI.          |
| `--verify-signature` | Also verify the Sigstore signature. Needs `cosign`. |
| `--no-modify-path`   | Never offer to edit shell settings.                 |

Set `REGULIK_INSTALL_DIR` to an absolute path to install elsewhere. The download
is always checked against the release SHA-256 checksums.
