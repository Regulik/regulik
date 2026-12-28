#!/usr/bin/env bash
set -euo pipefail

# Arrange a local release with independently known bytes and digest.
tools="$PWD/tools/release"
repo=$(mktemp -d)
trap 'rm -rf "$repo"' EXIT
cd "$repo"
git init -q
git -c user.name=CI -c user.email=ci@example.org commit -qm A --allow-empty
git tag v1.0.0
export GITHUB_REF_TYPE=tag GITHUB_REF_NAME=v1.0.0
mkdir -p dist/release
for name in ruli_1.0.0_{darwin,linux}_{amd64,arm64}.tar.gz checksums.txt checksums.txt.sigstore.json install.sh; do
  printf abc > "dist/release/$name"
done

# Act
deno run --allow-read --allow-env --allow-run=git "$tools/main.ts" manifest > manifest.json
verify() {
  jq -es --slurpfile expected manifest.json -f "$tools/verify-assets.jq"
}

# Assert the manifest and a complete upload split across two pages.
jq -e 'length == 7 and all(.[]; .size == 3 and .digest == "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")' manifest.json
jq 'map(.state = "uploaded") | reverse' manifest.json > assets.json
jq '.[:3], .[3:]' assets.json | verify

# Act and assert each invalid draft independently.
for change in \
  'map(if .name == "install.sh" then .name = "other" else . end)' \
  '.[0] = .[1]' '.[1:]' '. + [.[0]]' \
  '.[0].state = "starter"' '.[0].size += 1' \
  '.[0].digest = "sha256:deadbeef"' 'del(.[0].digest)'; do
  jq "$change" assets.json > invalid.json
  if verify < invalid.json; then
    echo "Accepted invalid assets: $change" >&2
    exit 1
  fi
done

# Arrange a real Git tag and a local GitHub CLI substitute.
git remote add origin "$repo"
GITHUB_SHA=$(git rev-parse HEAD)
export GITHUB_SHA
export GITHUB_REPOSITORY=example/repo
export GH_TOKEN=publish-token IMMUTABILITY_READ_TOKEN=read-token
mkdir bin
mkdir tools
ln -s "$tools" tools/release
export PATH="$repo/bin:$PATH"
cat > bin/gh <<'GH'
#!/usr/bin/env bash
set -eu
case "$*" in
  "api --paginate repos/example/repo/releases?per_page=100")
    echo '[{"tag_name":"v0.9.0","draft":false}]'
    cat page
    ;;
  "release create v1.0.0 --draft "*)
    echo create >> mutations
    cp draft page
    ;;
  "api --paginate repos/example/repo/releases/42/assets") cat uploaded ;;
  "api repos/example/repo/immutable-releases")
    test "$GH_TOKEN" = read-token
    cat immutable
    test ! -f api-error
    ;;
  "api --method PATCH repos/example/repo/releases/42 -F draft=false --silent")
    test "$GH_TOKEN" = publish-token
    echo publish >> mutations
    cp published page
    ;;
  *) echo "Unexpected GitHub mutation or request: $*" >> mutations; exit 1 ;;
esac
GH
chmod +x bin/gh
echo '[{"tag_name":"v1.0.0","id":42,"draft":true}]' > draft
jq '.[0].draft = false' draft > published

reject() {
  # Act
  if bash tools/release/publish.sh manifest.json 2>error; then exit 1; fi

  # Assert
  grep -F "$1" error || { cat error; exit 1; }
  test "$(cat mutations)" = "$2"
}

# An incomplete upload stays in draft, even on retry.
echo '[]' > page
: > mutations
jq '.[1:]' assets.json > uploaded
reject "Unexpected draft assets" create
cmp page draft
reject "Draft 42 already exists" create

# An unavailable API must never count as an absent release.
: > mutations
echo '{}' > page
reject "Invalid release listing" ""

# Arrange a complete upload after a successful early check.
cp assets.json uploaded
echo '{"enabled":true}' > immutable
GH_TOKEN="$IMMUTABILITY_READ_TOKEN" bash tools/release/require-immutable.sh

# Act and assert a setting change before publication.
echo '[]' > page
echo '{"enabled":false}' > immutable
reject "Cannot confirm immutable releases" create
cmp page draft

# A failed API call blocks publication even with an affirmative response body.
: > mutations
echo '[]' > page
echo '{"enabled":true}' > immutable
touch api-error
reject "Cannot confirm immutable releases" create
cmp page draft

# A fresh complete release is published exactly once.
rm api-error
: > mutations
echo '[]' > page
bash tools/release/publish.sh manifest.json
cmp page published
test "$(cat mutations)" = $'create\npublish'
reject "already published" $'create\npublish'
