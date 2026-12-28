#!/usr/bin/env bash
set -euo pipefail

# Arrange isolated Apple tools and sentinel credentials.
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
export PATH="$dir:$PATH" GITHUB_STEP_SUMMARY="$dir/summary" PLATFORM=darwin-arm64
export KEY=private-sentinel KEY_ID=private-sentinel ISSUER=private-sentinel
export SUBMISSION=12345678-abcd-4321-abcd-123456789abc
printf '#!/bin/sh\ncat\n' > "$dir/base64"
printf '#!/bin/sh\nexit 0\n' > "$dir/ditto"
cat > "$dir/xcrun" <<'SH'
#!/usr/bin/env bash
set -eu
echo "$*" >&2
echo "$2" >> "$GITHUB_STEP_SUMMARY.calls"
case "$2" in
  submit)
    [[ "$*" == *" --no-wait "* ]] || exit 1
    if [[ $MODE == malformed ]]; then echo '{"id":"private-sentinel"}'; exit 0; fi
    printf '{"id":"%s"}\n' "$SUBMISSION"
    ;;
  wait)
    [[ $3 == "$SUBMISSION" && "$*" == *" --timeout 15m "* ]] || exit 1
    case "$MODE" in
      accepted) echo '{"status":"Accepted"}' ;;
      rejected) echo '{"status":"Invalid"}'; exit 1 ;;
      timeout) exit 1 ;;
    esac
    ;;
  log)
    [[ $3 == "$SUBMISSION" && $MODE == rejected ]] || exit 1
    echo '{"status":"Invalid","statusCode":4000,"issues":[{"severity":"error","message":"missing timestamp private-sentinel","path":"private-sentinel"}]}'
    ;;
esac
SH
chmod +x "$dir"/{xcrun,base64,ditto}

check_case() {
  # Arrange
  : > "$GITHUB_STEP_SUMMARY"
  : > "$GITHUB_STEP_SUMMARY.calls"

  # Act
  local status=0
  MODE=$1 bash tools/release/notarize.sh > "$dir/output" 2>&1 || status=$?

  # Assert
  test "$status" = "$2"
  test "$(cat "$GITHUB_STEP_SUMMARY.calls")" = "$3"
  if grep -q private-sentinel "$dir/output" "$GITHUB_STEP_SUMMARY"; then exit 1; fi
  if [[ $1 != malformed ]]; then grep -q "$SUBMISSION" "$GITHUB_STEP_SUMMARY"; fi
}

check_case accepted 0 $'submit\nwait'
check_case rejected 1 $'submit\nwait\nlog'
grep -q 'Secure timestamp' "$dir/output"
check_case timeout 1 $'submit\nwait\nlog'
grep -q 'Apple log unavailable' "$dir/output"
check_case malformed 1 submit
