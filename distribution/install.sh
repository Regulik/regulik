#!/bin/sh
set -eu

fail() { printf 'ruli: %s\n' "$*" >&2; exit 1; }
valid_version() {
  printf '%s\n' "$1" | awk 'NR != 1 || !/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/ {exit 1}'
}
download() {
  curl -q -fsSL --proto '=https' --proto-redir '=https' --retry 2 --connect-timeout 15 --max-time 300 -o "$2" "$1"
}

configure_path() {
  resolved=$(command -v ruli || :)
  if [ -n "$resolved" ] && [ "$resolved" != "$bin" ]; then
    printf 'Warning: PATH resolves ruli to %s\n' "$resolved" >&2
  fi
  case ":${PATH}:" in *":$dir:"*) return 0 ;; esac
  printf 'Add %s to PATH.\n' "$dir"
  [ -n "${HOME:-}" ] || return 0
  [ "$dir" = "$HOME/.local/bin" ] || return 0
  # Keep variables literal until the user's next shell starts.
  # shellcheck disable=SC2016
  line='export PATH="$HOME/.local/bin:$PATH"'
  case ${SHELL:-} in
    */fish)
      # shellcheck disable=SC2016
      line='fish_add_path "$HOME/.local/bin"'; rc=${XDG_CONFIG_HOME:-$HOME/.config}/fish/config.fish ;;
    */zsh) rc=$HOME/.zshrc ;;
    */bash)
      rc=$HOME/.bashrc
      if [ -f "$HOME/.bash_profile" ]; then rc=$HOME/.bash_profile
      elif [ -f "$HOME/.bash_login" ]; then rc=$HOME/.bash_login
      elif [ -f "$HOME/.profile" ]; then rc=$HOME/.profile
      fi ;;
    *) printf '%s\n' "$line"; return 0 ;;
  esac
  printf '%s\n' "$line"
  [ "$modify" = yes ] && [ -z "${CI:-}" ] && [ -t 2 ] || return 0
  if [ -f "$rc" ] && grep -Fqx "$line" "$rc"; then return 0; fi
  printf 'Append to %s? [y/N] ' "$rc" >&2
  if read -r answer </dev/tty; then
    case $answer in y|Y|yes) mkdir -p "${rc%/*}"; printf '\n%s\n' "$line" >> "$rc" ;; esac
  fi
}

install_cli() {
  version='' strict=no modify=yes local_binary=''
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --version) shift; version=${1:?Expected version}; valid_version "$version" || fail 'Invalid version' ;;
      --verify-signature) strict=yes ;;
      --no-modify-path) modify=no ;;
      --local) shift; local_binary=${1:?Expected binary path} ;;
      *) fail "Unknown option: $1" ;;
    esac
    shift
  done
  case $(uname -s) in Darwin) os=darwin ;; Linux) os=linux ;; *) fail 'Unsupported OS' ;; esac
  case $(uname -m) in arm64|aarch64) arch=arm64 ;; x86_64|amd64) arch=amd64 ;; *) fail 'Unsupported architecture' ;; esac
  if [ "$strict" = yes ]; then
    [ -z "$local_binary" ] || fail 'Strict mode requires a signed release'
    command -v cosign >/dev/null || fail 'Cosign is required'
  fi
  if [ -z "${REGULIK_INSTALL_DIR:-}" ] && [ -z "${HOME:-}" ]; then
    fail 'Set REGULIK_INSTALL_DIR when HOME is unavailable'
  fi
  dir=${REGULIK_INSTALL_DIR:-$HOME/.local/bin}
  case "$dir" in /*) ;; *) fail 'Install directory must be absolute' ;; esac
  bin=$dir/ruli
  mkdir -p "$dir" || fail "Cannot create $dir"
  [ -w "$dir" ] || fail "Cannot write to $dir"
  lock=$dir/.ruli-install.lock
  mkdir "$lock" 2>/dev/null || fail 'Another installation is active or directory is not writable'
  tmp=
  trap 'if [ -n "$tmp" ]; then rm -rf "$tmp"; fi; rmdir "$lock"' EXIT
  trap 'exit 1' HUP INT TERM
  tmp=$(mktemp -d "$dir/.ruli.tmp-XXXXXX")
  [ ! -L "$bin" ] || fail "Conflicting symlink at $bin"
  current=
  if [ -e "$bin" ]; then
    if [ ! -f "$bin" ] || [ ! -x "$bin" ]; then fail "Conflicting file at $bin"; fi
    installed=$("$bin" --version) || fail 'Cannot identify installed version'
    current=${installed#ruli }
    if [ "$installed" = "$current" ] || ! valid_version "$current"; then fail "Conflicting executable at $bin"; fi
  fi

  if [ -n "$local_binary" ]; then
    [ -n "$version" ] || fail 'Expected local version'
    cp "$local_binary" "$tmp/ruli"
  else
    repo=https://github.com/Regulik/regulik
    if [ -z "$version" ]; then
      latest=$(curl -q -fsSLI --proto '=https' --proto-redir '=https' --max-time 60 -o /dev/null -w '%{url_effective}' "$repo/releases/latest")
      version=${latest#"$repo/releases/tag/v"}
      valid_version "$version" || fail 'Cannot resolve latest version'
      if [ -n "$current" ]; then
        awk -v a="$current" -v b="$version" 'BEGIN {
          split(a,x,"[.]"); split(b,y,"[.]")
          for(i=1;i<=3;i++) if(x[i]!=y[i]) exit (x[i]+0 > y[i]+0)
        }' || fail 'Downgrade requires --version'
      fi
    fi
    if [ "$current" = "$version" ] && [ "$strict" = no ]; then
      printf 'Ruli %s is already installed.\n' "$version"
      configure_path
      return
    fi
    base=$repo/releases/download/v$version
    file=ruli_${version}_${os}_${arch}.tar.gz
    download "$base/checksums.txt" "$tmp/checksums"
    if [ "$strict" = yes ]; then
      download "$base/checksums.txt.sigstore.json" "$tmp/bundle"
      cosign verify-blob --bundle "$tmp/bundle" \
        --certificate-identity "$repo/.github/workflows/release.yml@refs/tags/v$version" \
        --certificate-oidc-issuer https://token.actions.githubusercontent.com "$tmp/checksums"
    fi
    expected=$(awk -v name="$file" 'NF==2 && $2==name {print $1}' "$tmp/checksums")
    [ "${#expected}" = 64 ] || fail 'Missing or ambiguous checksum'
    download "$base/$file" "$tmp/archive"
    if command -v sha256sum >/dev/null; then actual=$(sha256sum < "$tmp/archive")
    else actual=$(shasum -a 256 < "$tmp/archive"); fi
    [ "${actual%% *}" = "$expected" ] || fail 'SHA-256 mismatch'
    tar -xzOf "$tmp/archive" ruli > "$tmp/ruli"
  fi

  chmod 755 "$tmp/ruli"
  reported=$("$tmp/ruli" --version) || fail 'Binary smoke test failed'
  [ "$reported" = "ruli $version" ] || fail 'Unexpected binary version'
  if [ "$current" = "$version" ] && cmp -s "$tmp/ruli" "$bin"; then
    printf 'Ruli %s is already installed.\n' "$version"
  else
    mv -f "$tmp/ruli" "$bin"
    printf 'Installed ruli %s at %s\n' "$version" "$bin"
  fi
  configure_path
}

install_cli "$@"
