#!/usr/bin/env bash
set -euo pipefail

# Arrange
verify="$PWD/tools/release/verify-tag.sh"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
git init -q --bare "$repo/remote"
git init -q "$repo/build"
cd "$repo/build"
git config user.name CI
git config user.email ci@example.org
git remote add origin "$repo/remote"
git commit -qm A --allow-empty
GITHUB_SHA=$(git rev-parse HEAD)
export GITHUB_SHA
git commit -qm B --allow-empty
other=$(git rev-parse HEAD)
git push -q origin HEAD:refs/heads/other
git checkout -q --detach "$GITHUB_SHA"

for kind in lightweight annotated; do
  export GITHUB_REF_NAME=v1.0.0
  set --
  if [[ $kind == annotated ]]; then set -- -a -m release; fi
  git tag -f "$@" "$GITHUB_REF_NAME"
  git push -qf origin "refs/tags/$GITHUB_REF_NAME"

  # Act and assert a matching tag
  bash "$verify"

  # Act and assert movement while the checkout stays at A
  git -c user.name=CI -c user.email=ci@example.org --git-dir="$repo/remote" tag -f "$@" "$GITHUB_REF_NAME" "$other"
  if bash "$verify"; then echo "Accepted moved $kind tag" >&2; exit 1; fi

  # Act and assert deletion
  git push -q origin ":refs/tags/$GITHUB_REF_NAME"
  if bash "$verify"; then echo "Accepted missing $kind tag" >&2; exit 1; fi
done
