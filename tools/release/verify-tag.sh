#!/usr/bin/env bash
set -euo pipefail

ref="refs/tags/${GITHUB_REF_NAME:?}"
expected=${GITHUB_SHA:?}
head=$(git rev-parse --verify 'HEAD^{commit}')
# Request both forms in one advertisement. Annotated tags have a peeled entry.
refs=$(git -c 'credential.helper=!gh auth git-credential' ls-remote --exit-code \
  origin "$ref" "$ref^{}")
actual=$(awk -v ref="$ref" '
  $2 == ref { tag = $1 }
  $2 == ref "^{}" { peeled = $1 }
  END {
    if (!tag) exit 1
    print peeled ? peeled : tag
  }
' <<< "$refs")

if [[ "$head" != "$expected" || "$actual" != "$expected" ]]; then
  echo "Refusing release: $ref resolves to $actual, HEAD is $head, expected $expected" >&2
  exit 1
fi
