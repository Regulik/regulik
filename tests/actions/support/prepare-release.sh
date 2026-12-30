#!/usr/bin/env bash
# Exercise the real installer without GitHub Releases or a live Control server.
set -euo pipefail

release="$(mktemp -d "$RUNNER_TEMP/action-release.XXXXXXXX")"
mkdir "$release/bin"
cd "$release"

cat > bin/curl <<'CURL'
#!/bin/sh
set -eu
test -z "${REGULIK_DEPLOY_TOKEN:-}"
while [ "$1" != -o ]; do shift; done
case "$3" in
  -w) echo "https://github.com/Regulik/regulik/releases/tag/v1.0.0" ;;
  https://github.com/Regulik/regulik/releases/download/v1.0.0/*)
    cp "$(dirname "$0")/../${3##*/}" "$2" ;;
  *) exit 1 ;;
esac
CURL

cat > ruli <<'CLI'
#!/bin/sh
set -eu
case "$1" in
  --version)
    test -z "${REGULIK_DEPLOY_TOKEN:-}"
    echo "ruli 1.0.0" ;;
  deploy)
    test "$#" = 2
    test "$2" = --json
    test "$REGULIK_URL" = https://deploy.example.com
    test "$REGULIK_DEPLOY_TOKEN" = action-test-token
    test "$PWD" = "$GITHUB_WORKSPACE"
    printf 'deployed\n' >> "$RUNNER_TEMP/action-result"
    echo '{"releaseId":"example","revision":1,"status":"applied"}' ;;
  *) exit 1 ;;
esac
CLI

chmod +x bin/curl ruli
case "$(uname -m)" in
  arm64|aarch64) arch=arm64 ;;
  x86_64|amd64) arch=amd64 ;;
  *) exit 1 ;;
esac
archive="ruli_1.0.0_$(uname -s | tr '[:upper:]' '[:lower:]')_${arch}.tar.gz"
tar -czf "$archive" ruli
shasum -a 256 "$archive" > checksums.txt
echo "$release/bin" >> "$GITHUB_PATH"
