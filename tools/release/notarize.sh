#!/usr/bin/env bash
set -euo pipefail
umask 077
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
printf '%s' "${KEY:?}" | base64 -D > "$temp/key.p8"
unset KEY
ditto -c -k --keepParent "dist/${PLATFORM:?}/ruli" "$temp/ruli.zip"

# Keep raw tool output private, including errors from authentication.
notary() {
  xcrun notarytool "$@" --key "$temp/key.p8" --key-id "${KEY_ID:?}" --issuer "${ISSUER:?}" 2>/dev/null
}

if ! id=$(notary submit "$temp/ruli.zip" --no-wait --output-format json |
  jq -er '.id' 2>/dev/null) ||
  [[ ! $id =~ ^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$ ]]; then
  echo "Apple submission failed or returned an invalid submission ID. Check credentials and archive." >&2
  exit 1
fi

echo "Apple notarization submission $id" | tee -a "${GITHUB_STEP_SUMMARY:?}"
if notary wait "$id" --timeout 15m --output-format json > "$temp/result" &&
  jq -es 'length == 1 and .[0].status == "Accepted"' "$temp/result" >/dev/null 2>&1; then
  exit 0
fi

echo "Notarization rejected or wait failed for $id. Requesting Apple diagnostics." >&2
# Only emit fixed categories and numeric codes. Paths and free text may contain secrets.
if ! notary log "$id" > "$temp/log" ||
  ! jq -e '{
    status: (if .status == "Invalid" then "Invalid" elif .status == "Rejected" then "Rejected" else "Unknown" end),
    statusCode: (.statusCode | if type == "number" then . else null end),
    issues: [.issues[]? | {
      severity: (if .severity == "error" then "error" elif .severity == "warning" then "warning" else "unknown" end),
      category: ((.message // "") |
        if test("timestamp"; "i") then "Secure timestamp"
        elif test("hardened runtime"; "i") then "Hardened runtime"
        elif test("entitlement"; "i") then "Entitlements"
        elif test("certificate|signat|signed"; "i") then "Code signing"
        else "Other" end)
    }] | .[:20]
  }' "$temp/log" >&2 2>/dev/null; then
  echo "Apple log unavailable. Check submission $id with notarytool info and log. Processing may still be in progress." >&2
fi
exit 1
