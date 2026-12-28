#!/usr/bin/env bash
set -euo pipefail

manifest=${1:?Expected local asset manifest}
tag=${GITHUB_REF_NAME:?}
releases="repos/${GITHUB_REPOSITORY:?}/releases"

# The list endpoint includes drafts for the publish job's write token.
lookup() {
  gh api --paginate "$releases?per_page=100" |
    jq -ers --arg tag "$tag" '
      if length == 0 or any(.[]; type != "array") then error("Invalid release listing") else . end |
      [ .[][] | select(.tag_name == $tag) ] |
      if any(.[]; .draft == false) then error("Release \($tag) is already published. Use a new version.")
      elif length == 0 then "absent"
      elif length == 1 and .[0].draft == true and (.[0].id | type) == "number" then .[0].id
      else error("Ambiguous release state for \($tag). Inspect GitHub Releases manually.") end'
}

id=$(lookup)
if [[ "$id" != absent ]]; then
  echo "Draft $id already exists for $tag. Inspect it in GitHub Releases and follow docs/cli-release.md#recover-a-failed-publication before retrying." >&2
  exit 1
fi

bash tools/release/verify-tag.sh
trap 'echo "Check GitHub Releases before retrying. See docs/cli-release.md#recover-a-failed-publication" >&2' ERR
gh release create "$tag" --draft --verify-tag --generate-notes dist/release/*
id=$(lookup)
if [[ "$id" == absent ]]; then
  echo "Created draft for $tag is not visible. Inspect GitHub Releases before retrying." >&2
  exit 1
fi

gh api --paginate "$releases/$id/assets" |
  jq -es --slurpfile expected "$manifest" -f tools/release/verify-assets.jq
bash tools/release/verify-tag.sh
GH_TOKEN=${IMMUTABILITY_READ_TOKEN:?} bash tools/release/require-immutable.sh
gh api --method PATCH "$releases/$id" -F draft=false --silent
