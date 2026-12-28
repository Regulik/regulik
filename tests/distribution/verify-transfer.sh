#!/usr/bin/env bash
set -euo pipefail

# Arrange distinct platform archives and capture the build job outputs.
tool="$PWD/tools/release/main.ts"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q
git -c user.name=CI -c user.email=ci@example.org commit -qm build --allow-empty
git tag v1.0.0
export GITHUB_REF_TYPE=tag GITHUB_REF_NAME=v1.0.0
mkdir -p dist/release distribution
touch distribution/install.sh
for platform in linux-amd64 linux-arm64 darwin-amd64 darwin-arm64; do
  printf '%s' "$platform" > "dist/release/ruli_1.0.0_${platform/-/_}.tar.gz"
  deno run --allow-read --allow-env --allow-run=git "$tool" platform-checksum --platform "$platform" >> outputs
done
while IFS= read -r output; do export "${output?}"; done < outputs

consolidate() {
  deno run --allow-read --allow-env --allow-write=dist --allow-run=git "$tool" checksums
}

reject() {
  # Act
  if consolidate 2>error; then exit 1; fi

  # Assert
  grep -F "$1" error
  test ! -e dist/release/checksums.txt
}

# A missing matrix output blocks signing.
SHA256_DARWIN_ARM64='' reject "Missing build checksum for ruli_1.0.0_darwin_arm64.tar.gz"

# An output from a different platform cannot authorize this archive.
SHA256_LINUX_ARM64="$SHA256_LINUX_AMD64" reject "Build checksum mismatch for ruli_1.0.0_linux_arm64.tar.gz"

# Same-size corruption during transfer is detected.
archive=dist/release/ruli_1.0.0_linux_amd64.tar.gz
printf linux-amd65 > "$archive"
reject "Build checksum mismatch for ruli_1.0.0_linux_amd64.tar.gz"

# Act on the intact download.
printf linux-amd64 > "$archive"
consolidate

# Assert the consolidated file independently.
cd dist/release
test "$(wc -l < checksums.txt)" -eq 4
shasum -a 256 -c checksums.txt
