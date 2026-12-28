#!/usr/bin/env bash
set -euo pipefail

if ! gh api "repos/${GITHUB_REPOSITORY:?}/immutable-releases" |
  jq -es 'length == 1 and .[0].enabled == true' >/dev/null; then
  echo "Cannot confirm immutable releases are enabled. Check repository settings and IMMUTABILITY_READ_TOKEN." >&2
  exit 1
fi
